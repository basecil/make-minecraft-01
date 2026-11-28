// DWINDLE run state: the island, the player, the aimed block, and the two
// verbs that define the game — mineBlock() takes a block out of the world,
// placeBlock() puts one back. Everything the HUD shows is derived here.

import { BLOCKS, GEM, HOLDABLE, ISLAND_MASS, PLAYER } from './config.js';
import { buildMesh, cubeMeshFor, raycast } from './mesh.js';
import { ParticleSystem } from './particles.js';
import { Player } from './player.js';
import { depthToGem, findSpawn, generateIsland, shrinkIsland } from './world.js';

const EMPTY_MESH = { vertices: new Float32Array(0) };

export class Game {
  constructor({ renderer, hud = null, audio = null, seed = 7 } = {}) {
    this.renderer = renderer;
    this.hud = hud;
    this.audio = audio;
    this.particles = new ParticleSystem();
    this.player = new Player();
    this.island = null;
    this.target = null;
    this.seed = seed >>> 0;
    this.state = 'play';
    this.pulse = 0;
    this.inventory = {};
    this.selected = HOLDABLE[0];
    this.mined = 0;
    this.islandMassMax = ISLAND_MASS;
    this.runCount = 0;
    this.onEnd = null;
    // Boot behind the title card; nothing simulates until Play.
    this.newRun(this.seed, 'title');
  }

  /** Start a run on the current world (used by the Play button). */
  start() {
    if (this.state === 'title') this.state = 'play';
    this.syncHud();
  }

  pause() {
    if (this.state !== 'play') return false;
    this.state = 'paused';
    return true;
  }

  resume() {
    if (this.state !== 'paused') return false;
    this.state = 'play';
    return true;
  }

  /** Restart with a brand new island, so a rerun is never the same shape. */
  restart() {
    this.runCount++;
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    this.newRun(this.seed);
    return this.seed;
  }

  /**
   * End the run once. Win and both fail states come through here so the score,
   * elapsed time and mass shown on the end card are always the final values.
   */
  end(kind, reason) {
    if (this.state !== 'play') return null;
    this.state = kind;
    if (this.audio) {
      if (kind === 'win') this.audio.win();
      else this.audio.fail();
    }
    this.endInfo = {
      kind,
      reason,
      score: this.score,
      elapsed: this.elapsed,
      massPercent: this.massPercent,
      mined: this.mined,
      collapses: this.collapses,
    };
    this.onEnd?.(this.endInfo);
    return this.endInfo;
  }

  get score() {
    const base = this.mined * 10 + this.collapses * 25;
    if (this.state !== 'win') return base;
    return base + 500 + Math.max(0, Math.round(240 - this.elapsed));
  }

  /** Fresh world, fresh player, fresh counters. */
  newRun(seed, phase = 'play') {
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
    this.falling = [];
    this.shake = 0;
    this.islandMassMax = ISLAND_MASS;
    this.islandMass = ISLAND_MASS;
    this.collapsed = new Set();
    this.collapses = 0;
    this.falling = [];
    this.shake = 0;
    this.elapsed = 0;
    this.endInfo = null;
    this.cameraOverride = null;
    this.state = phase;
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
    this.audio?.collapse();
    this.lastCollapse = result;
    this.spawnFallingBlocks(result.removed);
    this.shake = 1;
    this.rebuild();
    this.notify(`RIM COLLAPSE \u2014 ${this.massPercent}% LEFT`, 2200);
    this.syncHud();
  }

  /**
   * The blocks the rim just lost become loose cubes that tumble past the
   * island instead of blinking out, so the shrink is felt as well as read. The
   * batch is capped: a collapse can take a lot of blocks.
   */
  spawnFallingBlocks(removed, limit = 72) {
    const step = Math.max(1, Math.ceil(removed.length / limit));
    for (let i = 0; i < removed.length; i += step) {
      const b = removed[i];
      const jitter = (n) => (((b.x * 73 + b.y * 131 + b.z * 17 + n) % 11) / 11 - 0.5);
      this.falling.push({
        x: b.x, y: b.y, z: b.z, id: b.id,
        dx: 0, dy: 0, dz: 0,
        vx: jitter(1) * 1.9,
        vy: -0.6 - Math.abs(jitter(2)) * 1.6,
        vz: jitter(3) * 1.9,
        spin: jitter(4),
        size: 1,
        life: 2.8,
        ttl: 2.8,
      });
    }
  }

  updateFalling(dt) {
    if (this.falling.length === 0) return;
    let write = 0;
    for (const f of this.falling) {
      f.vy -= 15 * dt;
      f.dx += f.vx * dt;
      f.dy += f.vy * dt;
      f.dz += f.vz * dt;
      f.life -= dt;
      f.size = Math.max(0.18, f.life / f.ttl);
      if (f.life > 0 && f.y + f.dy > -18) this.falling[write++] = f;
      else this.particles.spawnDust(f.x + f.dx, f.y + f.dy, f.z + f.dz, 1);
    }
    this.falling.length = write;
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
      depth: this.depthToGem(),
      score: this.score,
      clock: this.hud.formatTime(this.elapsed),
      inventory: this.inventory,
      selected: this.selected,
    });
  }

  /** Blocks from the player's eye to the heart-gem, rounded. */
  depthToGem() {
    return Math.max(0, Math.round(depthToGem(this.island, this.player.eye)));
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
    this.audio?.mine();
    if (id === GEM) {
      // The goal: taking the heart-gem out of the core ends the run in a win.
      this.audio?.gem();
      this.inventory[id] = (this.inventory[id] ?? 0) + 1;
      this.lastMined = { ...hit, id };
      this.rebuild();
      this.syncHud();
      this.end('win', 'gem');
      return this.lastMined;
    }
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
    if (this.islandMass <= 0) this.end('fail', 'depleted');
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
    this.audio?.place();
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
    if (this.state !== 'play') return;
    this.elapsed += dt;
    this.player.update(dt, this.island, {
      forward: 0, strafe: 0, jump: false, ...cmd,
    });
    this.particles.update(dt);
    this.updateFalling(dt);
    this.shake = Math.max(0, this.shake - dt * 1.5);
    this.aim();
    this.syncHud();
    if (this.player.pos[1] < PLAYER.killY) this.end('fail', 'fell');
  }

  render(time) {
    const r = this.renderer;
    // Staged scenes (and the screenshot harness) can park a free camera; the
    // live game always follows the player.
    const cam = this.cameraOverride;
    let eye = cam ? cam.eye : this.player.eye;
    let yaw = cam ? cam.yaw : this.player.yaw;
    if (this.shake > 0) {
      // A short kick when the rim gives way: enough to feel, not to disorient.
      const s = this.shake * this.shake;
      eye = [eye[0] + Math.sin(time * 61) * 0.09 * s, eye[1] + Math.sin(time * 47) * 0.11 * s, eye[2]];
      yaw += Math.sin(time * 53) * 0.012 * s;
    }
    r.setCamera(eye, yaw, cam ? cam.pitch : this.player.pitch);
    r.frame(time);
    r.clear();
    r.drawSky();
    r.drawWorld();
    if (this.falling.length > 0) {
      r.setGhostMesh(cubeMeshFor(this.falling));
      r.drawGhost();
      this.ghostWasDrawn = true;
    } else if (this.ghostWasDrawn) {
      r.setGhostMesh(EMPTY_MESH);
      this.ghostWasDrawn = false;
    }
    if (this.target) r.drawHighlight([this.target.x, this.target.y, this.target.z], [1.0, 0.66, 0.36]);
    const particles = this.particles.buffer;
    r.drawParticles(particles.data, particles.count);
    this.drawGemGlow(time);
  }

  /**
   * The heart-gem's light: a pulsing additive halo sitting in the open throat
   * above the gem, so from the rim you see cyan light climbing out of the core.
   */
  drawGemGlow(time) {
    if (!this.gemIntact()) return;
    const g = this.island.gem;
    const cx = g.x + 0.5;
    const cz = g.z + 0.5;
    const pulse = 0.86 + 0.14 * Math.sin(time * 2.4);
    // The throat floor glows where the core is buried: a pool of light with a
    // little haze rising off it, kept inside the funnel so it reads as light
    // in a hole rather than a beacon floating over the island.
    const floorY = g.y + 3.5;
    const pool = new Float32Array([
      cx, floorY + 0.5, cz, 0.13, 0.42, 0.52, 1.7 * pulse,
      cx, floorY + 1.1, cz, 0.07, 0.22, 0.3, 1.3 * pulse,
    ]);
    this.renderer.drawGlow(pool);
    // Once the player breaks through, the gem itself lights the pocket. A
    // staged screenshot can force the close halo on (forceGemGlow) so the cover
    // shows the core's light even from a distance.
    if (this.depthToGem() < 6 || this.forceGemGlow) {
      // Keep the close halo a cyan tint rather than an additive white flare.
      this.renderer.drawGlow(new Float32Array([
        cx, g.y + 0.6, cz, 0.10, 0.60, 0.70, 0.85 * pulse,
      ]));
    }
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
