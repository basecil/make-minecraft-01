// DWINDLE boot module: renderer, run state, input map and the overlay flow
// (title -> play -> win/fail -> restart). The game itself lives in game.js;
// this file owns the DOM shell and the frame loop.

import { AIR, BLOCKS, HOLDABLE, SHOT_SCENES } from './config.js';
import { createRenderer } from './renderer.js';
import { buildMesh, emitCube } from './mesh.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { Game } from './game.js';
import { collapseEdge } from './world.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 7) || 7;
const paletteMode = params.get('palette') === '1';
// Screenshot staging: ?shot=<scene>&seed=N freezes a deterministic frame and
// flips window.__shotReady after it has rendered twice.
const shotParam = params.get('shot');
const shotMode = SHOT_SCENES.includes(shotParam);
const SHOT_TIME = 2.2;

const byId = (id) => document.getElementById(id);
const canvas = byId('game');
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  window.__gameError = 'WebGL context lost';
});

const renderer = createRenderer(canvas);
const hud = createHud();
const audio = createAudio();
const game = new Game({ renderer, hud, audio, seed });

/** Overlay flow. Every state has a visible way forward, so no dead ends. */
const ui = {
  show(name) {
    byId('title').hidden = name !== 'title';
    byId('pause').hidden = name !== 'paused';
    byId('end').hidden = name !== 'end';
    hud.setVisible(name === 'play' || name === 'paused');
  },
  end(info) {
    const win = info.kind === 'win';
    // The card copy is keyed by the reason (gem / fell / depleted); the
    // eyebrow follows the outcome.
    const key = win ? 'win' : info.reason;
    byId('end-eyebrow').textContent = win ? 'the core is yours' : 'run over';
    const titles = {
      win: 'HEART-GEM TAKEN',
      fell: 'THE VOID TOOK YOU',
      depleted: 'THE ISLAND IS GONE',
    };
    const bodies = {
      win: `You cut the heart-gem out of the core with ${info.massPercent}% of the island still under your feet.`,
      fell: 'You stepped off the shrinking edge and the island kept going without you.',
      depleted: 'You mined the island down to nothing before you reached the core.',
    };
    const title = byId('end-title');
    title.textContent = titles[key] ?? titles.fell;
    title.className = `end-title ${win ? 'win' : 'fail'}`;
    byId('end-body').textContent = bodies[key] ?? '';
    byId('end-score').textContent = String(info.score);
    byId('end-time').textContent = hud.formatTime(info.elapsed);
    byId('end-mass').textContent = `${info.massPercent}%`;
    this.show('end');
  },
};

const input = createInput(canvas, {
  // Only capture the mouse when a run is actually being played: a press on
  // the paused/title backdrop must not steal the click from the overlay.
  lock: () => {
    if (game.state === 'play') input.requestLock();
  },
  mine: () => {
    if (game.state === 'play') game.mineBlock();
  },
  place: () => {
    if (game.state === 'play') game.placeBlock();
  },
  cycle: (direction) => {
    if (game.state === 'play') game.cycleSelected(direction);
  },
  pause: () => {
    // Esc must hand the mouse back, not keep it trapped under the overlay.
    if (game.state === 'play' && game.pause()) {
      input.releaseLock();
      ui.show('paused');
    }
  },
  keyPressed: (code) => {
    if (game.state !== 'play') return;
    if (code === 'KeyF') game.placeBlock();
    const digit = /^Digit([1-9])$/.exec(code);
    if (digit) {
      const kind = HOLDABLE[Number(digit[1]) - 1];
      if (kind !== undefined) game.selectKind(kind);
    }
    if (code === 'KeyM') toggleMute();
  },
});

game.onEnd = (info) => {
  input.releaseLock();
  ui.end(info);
};

function startRun() {
  audio.unlock();
  game.start();
  ui.show('play');
  input.requestLock();
}

function resume() {
  audio.unlock();
  if (game.resume()) ui.show('play');
  input.requestLock();
}

function restart() {
  audio.unlock();
  game.restart();
  ui.show('play');
  input.requestLock();
}

function abandon() {
  game.pause();
  game.restart();
  game.state = 'title';
  ui.show('title');
  input.releaseLock();
}

function toggleMute() {
  audio.unlock();
  const muted = game.audio ? game.audio.toggle() : false;
  const label = muted ? 'SOUND OFF' : 'SOUND ON';
  byId('mute-btn').textContent = label;
  byId('mute-title').textContent = `Sound: ${muted ? 'off' : 'on'}`;
}

byId('play-btn').addEventListener('click', () => startRun());
byId('resume-btn').addEventListener('click', () => resume());
byId('restart-btn').addEventListener('click', () => restart());
byId('quit-btn').addEventListener('click', () => abandon());
byId('pause').addEventListener('click', (event) => {
  // Clicking the paused backdrop resumes; its own buttons keep their meaning.
  if (event.target.closest('button')) return;
  resume();
});
byId('mute-btn').addEventListener('click', (event) => {
  event.stopPropagation();
  toggleMute();
});
byId('mute-title').addEventListener('click', (event) => {
  event.stopPropagation();
  toggleMute();
});

/** Debug-only palette row: one cube of every named kind, floating in the sky. */
function withPaletteRow(mesh) {
  const ids = BLOCKS.filter((b) => b.id !== AIR).map((b) => b.id);
  const row = [];
  ids.forEach((id, i) => emitCube(row, 7 + i * 1.7, 24, 34, id));
  const vertices = new Float32Array(mesh.vertices.length + row.length);
  vertices.set(mesh.vertices, 0);
  vertices.set(row, mesh.vertices.length);
  return { vertices, faces: mesh.faces + ids.length * 6 };
}

if (paletteMode) {
  const mesh = withPaletteRow(buildMesh(game.island));
  renderer.setMesh(mesh);
  game.mesh = mesh;
  ui.show('none');
}

ui.show(paletteMode ? 'none' : 'title');

/** Aim a fixed camera at a world point (used by the staged scenes). */
function lookFrom(eye, target) {
  const dx = target[0] - eye[0];
  const dy = target[1] - eye[1];
  const dz = target[2] - eye[2];
  game.cameraOverride = {
    eye,
    yaw: Math.atan2(-dx, -dz),
    pitch: Math.atan2(dy, Math.hypot(dx, dz)),
  };
}

/**
 * Set up one of the four screenshot scenes from the seed alone. Every choice
 * (spawn, target column, camera eye) is derived from the island, so the same
 * scene and seed always frame the same shot.
 */
function stageShot(scene, shotSeed) {
  game.newRun(shotSeed, 'play');
  const isl = game.island;
  const cx = isl.center[0] + 0.5;
  const cz = isl.center[1] + 0.5;

  if (scene === 'title') {
    game.state = 'title';
    ui.show('title');
    return;
  }

  game.start();
  ui.show('play');

  if (scene === 'play') {
    const spawn = game.spawn;
    game.player.spawnAt(spawn.x, spawn.y, spawn.z, spawn.yaw);
    // Walk outwards from the spawn column until the crosshair genuinely hits
    // a ground block, so the staged break is never an empty swing.
    let hit = null;
    let broken = null;
    const eye = game.player.eye;
    for (let radius = 2; radius <= 5 && !hit; radius++) {
      for (let dz = -radius; dz <= radius && !hit; dz++) {
        for (let dx = -radius; dx <= radius && !hit; dx++) {
          const x = Math.floor(spawn.x) + dx;
          const z = Math.floor(spawn.z) + dz;
          const top = isl.groundHeight(x, z);
          if (top < 2 || isl.isSolid(x, top + 1, z)) continue;
          const ddx = x + 0.5 - eye[0];
          const ddy = top + 0.5 - eye[1];
          const ddz = z + 0.5 - eye[2];
          const dist = Math.hypot(ddx, ddy, ddz);
          if (dist < 1.8 || dist > 5.2) continue;
          game.player.yaw = Math.atan2(-ddx, -ddz);
          game.player.pitch = Math.atan2(ddy, Math.hypot(ddx, ddz));
          const aimed = game.aim();
          if (aimed && aimed.x === x && aimed.y === top && aimed.z === z) hit = aimed;
        }
      }
    }
    if (hit) {
      broken = { ...hit };
      game.mineBlock();
      // Keep one shrunken cube and the fresh chips frozen at the break, so the
      // shot reads as a block mid-break rather than an empty hole.
      game.falling.push({
        x: broken.x, y: broken.y, z: broken.z, id: broken.id,
        dx: 0.06, dy: 0.03, dz: 0.02, vx: 0, vy: 0, vz: 0, spin: 0,
        size: 0.54, life: 99, ttl: 99,
      });
      game.target = null;
    }
    // A freshly placed block on top of a neighbour of the break, so both the
    // mid-break cube and the placement sit in one frame.
    if (broken) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const px = broken.x + dx;
        const pz = broken.z + dz;
        const top = isl.groundHeight(px, pz);
        if (top < 0 || isl.isSolid(px, top + 1, pz)) continue;
        isl.set(px, top + 1, pz, HOLDABLE[0]);
        isl.solid++;
        game.lastPlaced = { x: px, y: top + 1, z: pz, id: HOLDABLE[0] };
        break;
      }
      // Close, elevated framing so the shrunken cube, the chips and the new
      // block are all legible at a glance.
      lookFrom(
        [broken.x + 3.6, broken.y + 3.8, broken.z + 4.2],
        [broken.x + 0.5, broken.y + 0.4, broken.z + 0.5],
      );
    }
    game.inventory = { 1: 3, 2: 1, 3: 2, 4: 0, 5: 1 };
    game.selected = HOLDABLE[0];
  } else if (scene === 'collapse') {
    // A late run: several rim peels in, the core opened, the mass at 34%.
    // Take a full rim band per collapse so the cover island is clearly thinner.
    for (let i = 0; i < 4; i++) collapseEdge(isl, { maxBlocks: 600 });
    const g = isl.gem;
    for (let y = g.y + 1; y <= g.y + 5; y++) isl.mine(g.x, y, g.z);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      isl.mine(g.x + dx, g.y + 4, g.z + dz);
    }
    game.islandMass = 34;
    game.collapses = 4;
    game.mined = 66;
    game.player.spawnAt(cx, 26, cz, 0);
    lookFrom([cx + 10, g.y + 15, cz + 13], [cx, g.y + 2.2, cz]);
  } else if (scene === 'nearfall') {
    game.islandMass = 88;
    game.shrinkIsland();
    for (let i = 0; i < 24; i++) game.updateFalling(1 / 60);
    game.shake = 0;
    const removed = game.lastCollapse?.removed ?? [];
    const focus = removed.reduce((best, b) => {
      const dist = Math.hypot(b.x - cx, b.z - cz);
      return !best || dist > best.dist ? { x: b.x, y: b.y, z: b.z, dist } : best;
    }, null) ?? { x: Math.round(cx), y: 14, z: Math.round(cz) };
    // Stand on the surviving edge nearest the falling band.
    let stand = null;
    for (let z = 0; z < isl.sizeZ; z++) {
      for (let x = 0; x < isl.sizeX; x++) {
        const top = isl.groundHeight(x, z);
        if (top < 2) continue;
        const d = Math.hypot(x + 0.5 - focus.x, z + 0.5 - focus.z);
        if (!stand || d < stand.d) stand = { x: x + 0.5, y: top + 1, z: z + 0.5, d };
      }
    }
    const eye = stand ? [stand.x, stand.y + 1.6, stand.z] : [cx, 24, cz + 7];
    game.player.spawnAt(eye[0], eye[1] - 1.6, eye[2], 0);
    lookFrom(eye, [focus.x + 0.5, focus.y - 0.6, focus.z + 0.5]);
  }

  game.rebuild();
  game.syncHud();
}

if (shotMode) stageShot(shotParam, seed);
window.__shot = { mode: shotMode, scene: shotParam, seed };

const paletteEye = [12.0, 25.2, 40.6];
let time = 0;
let last = performance.now();
let frames = 0;
let fpsAt = performance.now();
let fps = 0;
let cpuTotal = 0;
let cpuFrames = 0;
let shotFrames = 0;

function draw(now) {
  const started = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  time += dt;

  // A staged shot is frozen: no look, no physics, no clock, and a fixed render
  // time, so two runs of the same scene and seed produce the same framing.
  const renderTime = shotMode ? SHOT_TIME : time;
  if (!shotMode) {
    const [dx, dy] = input.takeLook();
    if ((dx || dy) && game.state === 'play') game.player.look(dx, dy);
    if (game.state === 'play') game.update(dt, input.command());
    else game.update(0, {});
  }

  if (paletteMode) {
    renderer.setCamera(paletteEye, 0, 0.02);
    renderer.frame(renderTime);
    renderer.clear();
    renderer.drawSky();
    renderer.drawWorld();
  } else if (game.state === 'title') {
    // A slow orbit behind the title card, so the island is the backdrop.
    const g = game.island.gem;
    const angle = renderTime * 0.08 + 0.6;
    const eye = [g.x + 26 * Math.cos(angle), g.y + 16, g.z + 26 * Math.sin(angle)];
    const yaw = Math.atan2(-(g.x + 0.5 - eye[0]), -(g.z + 0.5 - eye[2]));
    const pitch = Math.atan2(g.y + 2 - eye[1], Math.hypot(g.x + 0.5 - eye[0], g.z + 0.5 - eye[2]));
    renderer.setCamera(eye, yaw, pitch);
    renderer.frame(renderTime);
    renderer.clear();
    renderer.drawSky();
    renderer.drawWorld();
    game.drawGemGlow(renderTime);
  } else {
    game.render(renderTime);
  }

  frames++;
  cpuTotal += performance.now() - started;
  cpuFrames++;
  if (now - fpsAt > 500) {
    fps = (frames * 1000) / (now - fpsAt);
    window.__dwindle.fps = fps;
    window.__dwindle.frameMs = cpuTotal / Math.max(cpuFrames, 1);
    frames = 0;
    cpuTotal = 0;
    cpuFrames = 0;
    fpsAt = now;
  }
  if (shotMode) {
    shotFrames++;
    // Two rendered frames is the contract: scene on screen, then ready.
    if (shotFrames >= 2) window.__shotReady = true;
  }
  requestAnimationFrame(draw);
}

window.__dwindle = {
  game,
  hud,
  audio,
  ui,
  startRun,
  restart,
  resume,
  get island() { return game.island; },
  get player() { return game.player; },
  get mesh() { return { faces: game.mesh?.faces ?? 0, vertices: (game.mesh?.vertices.length ?? 0) / 10, buildMs: game.mesh?.buildMs ?? 0 }; },
  get builds() { return game.builds; },
  renderer,
  input,
  rebuild: () => game.rebuild(),
  fps: 0,
  frameMs: 0,
  seed,
  project: (p) => renderer.project(p),
  paletteCenters: BLOCKS.filter((b) => b.id !== AIR).map((b, i) => [7 + i * 1.7 + 0.5, 24.5, 34.6]),
  blocks: BLOCKS.filter((b) => b.id !== AIR).map((b) => ({
    id: b.id,
    name: b.name,
    color: b.color,
    faces: [b.top ?? b.color, b.side ?? b.color, b.bottom ?? b.color],
  })),
  /** Deterministic physics steps for the verification harness. */
  tick(dt, cmd = {}) {
    if (cmd.look) game.player.look(cmd.look[0], cmd.look[1]);
    game.update(dt, cmd);
    return game.player.pos;
  },
  get spawn() { return game.spawn; },
  mine: () => game.mineBlock(),
  place: () => game.placeBlock(),
  select: (id) => game.selectKind(id),
};

requestAnimationFrame(draw);
