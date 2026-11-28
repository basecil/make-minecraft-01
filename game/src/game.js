// DWINDLE run state: the island, the player, the aimed block, and the two
// verbs that define the game — mineBlock() takes a block out of the world,
// placeBlock() puts one back. Everything the HUD shows is derived here.

import { BLOCKS, GEM, HOLDABLE, ISLAND_MASS, PLAYER } from './config.js';
import { buildMesh, raycast } from './mesh.js';
import { ParticleSystem } from './particles.js';
import { Player } from './player.js';
import { findSpawn, generateIsland, shrinkIsland } from './world.js';

export class Game {
  constructor({ renderer, hud = null, audio = null } = {}) {
    this.renderer = renderer;
    this.hud = hud;
    this.audio = audio;
    this.particles = new ParticleSystem();
    this.player = new Player();
    this.island = null;
    this.target = null;
    this.seed = 7;
    this.state = 'play';
    this.pulse = 0;
    this.inventory = {};
    this.selected = HOLDABLE[0];
    this.mined = 0;
    this.islandMassMax = ISLAND_MASS;
    this.newRun(this.seed);
  }

  /** Fresh world, fresh player, fresh counters. */
  newRun(seed) {
    this.seed = seed >>> 0;
    this.island = generateIsland(this.seed);
    const spawn = findSpawn(this.island);
    this.spawn = spawn;
    this.player.spawnAt(spawn.x, spawn.y, spawn.z, spawn.yaw);
    this.particles.clear();
    this.target = null;
    this.state = 'play';
    this.inventory = {};
    for (const id of HOLDABLE) this.inventory[id] = 0;
    this.selected = HOLDABLE[0];
    this.mined = 0;
    this.islandMassMax = ISLAND_MASS;
    this.islandMass = ISLAND_MASS;
    this.collapsed = new Set();
    this.collapses = 0;
    this.rebuild();
    this.syncHud();
  }

  /**
   * Called after every mine. Crosses at most one threshold per call, and the
   * peel is applied to the grid straight away, so collision and the mesh both
   * see the new edge on the next frame.
   */
  shrinkIsland() {
    const result = shrinkIsland(this.island, this.massPercent, this.collapsed);
    if (result) this.onCollapse(result);
    return result;
  }

  onCollapse(result) {
    this.collapses++;
    this.lastCollapse = result;
    this.rebuild();
    this.notify(`RIM COLLAPSE \u2014 ${this.massPercent}% LEFT`, 2200);
    this.syncHud();
  }

  /** Percent of the island still standing, floored. Never goes up. */
  get massPercent() {
    return Math.max(0, Math.floor((100 * this.islandMass) / this.islandMassMax));
  }

  get blocksLost() {
    return this.islandMassMax - this.islandMass;
  }

  /** Push the HUD snapshot. Cheap: the HUD only writes changed fields. */
  syncHud() {
    if (!this.hud) return;
    this.hud.render({
      massPercent: this.massPercent,
      blocksLost: this.blocksLost,
      collapses: this.collapses ?? 0,
      inventory: this.inventory,
      selected: this.selected,
    });
  }

  /** Choose a block kind to place (1..5 on the keyboard, wheel cycles). */
  selectKind(id) {
    if (!HOLDABLE.includes(id)) return;
    this.selected = id;
    this.syncHud();
  }

  cycleSelected(direction) {
    const at = HOLDABLE.indexOf(this.selected);
    const next = (at + direction + HOLDABLE.length) % HOLDABLE.length;
    this.selectKind(HOLDABLE[next]);
  }

  notify(text) {
    this.hud?.toast(text);
    this.lastToast = text;
  }

  /** Rebuild the visible mesh. Called only when the grid changes. */
  rebuild() {
    const started = performance.now();
    this.builds = (this.builds ?? 0) + 1;
    const mesh = buildMesh(this.island);
    this.renderer.setMesh(mesh);
    mesh.buildMs = performance.now() - started;
    this.mesh = mesh;
    return mesh;
  }

  /** What the crosshair is currently on (or null). */
  aim() {
    const eye = this.player.eye;
    const dir = this.player.forward;
    this.target = raycast(this.island, eye, dir, PLAYER.reach);
    return this.target;
  }

  /**
   * Remove the aimed block. Highlights, particle burst and mesh rebuild all
   * belong to this one verb so every caller (mouse, keyboard, staged scene)
   * gets the same behaviour.
   */
  mineBlock() {
    const hit = this.aim();
    if (!hit) return null;
    const id = this.island.mine(hit.x, hit.y, hit.z);
    if (id === 0) return null;
    this.particles.spawnBreak(hit.x, hit.y, hit.z, id);
    if (id !== GEM) {
      this.inventory[id] = (this.inventory[id] ?? 0) + 1;
      this.mined++;
      // The twist: the block leaves the island's mass for good. A block the
      // player placed earlier still costs a unit when it is mined again, so
      // placing can never be used to farm the island back.
      this.islandMass = Math.max(0, this.islandMass - 1);
      if (HOLDABLE.includes(id)) this.selected = id;
    }
    this.rebuild();
    this.lastMined = { ...hit, id };
    this.shrinkIsland();
    this.syncHud();
    return this.lastMined;
  }

  /**
   * Put the held block on the aimed face. Only blocks the player has actually
   * mined can be placed, and a placement never gives the island its mass back
   * (mass is spent by mining and is not refunded here).
   */
  placeBlock() {
    const kind = this.selected;
    const have = this.inventory[kind] ?? 0;
    if (have <= 0) {
      this.notify(`NO ${this.blockName(kind).toUpperCase()} LEFT`);
      return null;
    }
    const hit = this.aim();
    if (!hit) return null;
    const x = hit.x + hit.normal[0];
    const y = hit.y + hit.normal[1];
    const z = hit.z + hit.normal[2];
    if (!this.island.inBounds(x, y, z)) return null;
    if (this.island.isSolid(x, y, z)) return null;
    if (this.playerOverlaps(x, y, z)) {
      this.notify('TOO CLOSE TO PLACE');
      return null;
    }
    this.island.set(x, y, z, kind);
    this.island.solid++;
    this.inventory[kind] = have - 1;
    this.rebuild();
    this.particles.spawnBreak(x + 0.5, y + 0.5, z + 0.5, kind, 5);
    this.lastPlaced = { x, y, z, id: kind };
    this.syncHud();
    return this.lastPlaced;
  }

  /** Does the player's body box overlap this voxel cell? */
  playerOverlaps(x, y, z) {
    const p = this.player.pos;
    const hw = this.player.width / 2;
    return (
      p[0] + hw > x && p[0] - hw < x + 1 &&
      p[1] + this.player.height > y && p[1] < y + 1 &&
      p[2] + hw > z && p[2] - hw < z + 1
    );
  }

  update(dt, cmd = {}) {
    this.pulse += dt;
    this.player.update(dt, this.island, {
      forward: 0, strafe: 0, jump: false, ...cmd,
    });
    this.particles.update(dt);
    this.aim();
    this.syncHud();
  }

  render(time) {
    const r = this.renderer;
    r.setCamera(this.player.eye, this.player.yaw, this.player.pitch);
    r.frame(time);
    r.clear();
    r.drawSky();
    r.drawWorld();
    if (this.target) r.drawHighlight([this.target.x, this.target.y, this.target.z], [1.0, 0.66, 0.36]);
    const particles = this.particles.buffer;
    r.drawParticles(particles.data, particles.count);
  }

  blockName(id) {
    return BLOCKS[id]?.name ?? 'Block';
  }

  /** True while the gem block is still in the world. */
  gemIntact() {
    const g = this.island.gem;
    return this.island.get(g.x, g.y, g.z) === GEM;
  }
}
