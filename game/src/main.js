// DWINDLE boot module: renderer, run state, input map and the overlay flow
// (title -> play -> win/fail -> restart). The game itself lives in game.js;
// this file owns the DOM shell and the frame loop.

import { AIR, BLOCKS, HOLDABLE } from './config.js';
import { createRenderer } from './renderer.js';
import { buildMesh, emitCube } from './mesh.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { Game } from './game.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 7) || 7;
const paletteMode = params.get('palette') === '1';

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

const paletteEye = [12.0, 25.2, 40.6];
let time = 0;
let last = performance.now();
let frames = 0;
let fpsAt = performance.now();
let fps = 0;
let cpuTotal = 0;
let cpuFrames = 0;

function draw(now) {
  const started = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  time += dt;

  const [dx, dy] = input.takeLook();
  if ((dx || dy) && game.state === 'play') game.player.look(dx, dy);
  if (game.state === 'play') game.update(dt, input.command());
  else game.update(0, {});

  if (paletteMode) {
    renderer.setCamera(paletteEye, 0, 0.02);
    renderer.frame(time);
    renderer.clear();
    renderer.drawSky();
    renderer.drawWorld();
  } else if (game.state === 'title') {
    // A slow orbit behind the title card, so the island is the backdrop.
    const g = game.island.gem;
    const angle = time * 0.08 + 0.6;
    const eye = [g.x + 26 * Math.cos(angle), g.y + 16, g.z + 26 * Math.sin(angle)];
    const yaw = Math.atan2(-(g.x + 0.5 - eye[0]), -(g.z + 0.5 - eye[2]));
    const pitch = Math.atan2(g.y + 2 - eye[1], Math.hypot(g.x + 0.5 - eye[0], g.z + 0.5 - eye[2]));
    renderer.setCamera(eye, yaw, pitch);
    renderer.frame(time);
    renderer.clear();
    renderer.drawSky();
    renderer.drawWorld();
    game.drawGemGlow(time);
  } else {
    game.render(time);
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
