// DWINDLE boot module (interaction stage): renders the run and routes input to
// the game — mouse and left click mine the highlighted block, the loop draws
// the aim outline before any click.

import { AIR, BLOCKS, HOLDABLE } from './config.js';
import { createRenderer } from './renderer.js';
import { buildMesh, emitCube } from './mesh.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { Game } from './game.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 7) || 7;
const paletteMode = params.get('palette') === '1';

const canvas = document.getElementById('game');
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  window.__gameError = 'WebGL context lost';
});
const renderer = createRenderer(canvas);

const hud = createHud();
const game = new Game({ renderer, hud });
document.getElementById('title').hidden = true;
hud.setVisible(true);

const input = createInput(canvas, {
  lock: () => input.requestLock(),
  mine: () => game.mineBlock(),
  place: () => game.placeBlock(),
  cycle: (direction) => game.cycleSelected(direction),
  keyPressed: (code) => {
    if (code === 'KeyF') game.placeBlock();
    const digit = /^Digit([1-9])$/.exec(code);
    if (digit) {
      const kind = HOLDABLE[Number(digit[1]) - 1];
      if (kind !== undefined) game.selectKind(kind);
    }
  },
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

function applyPalette() {
  const mesh = withPaletteRow(buildMesh(game.island));
  renderer.setMesh(mesh);
  game.mesh = mesh;
}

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
  if (dx || dy) game.player.look(dx, dy);
  game.update(dt, input.command());

  if (paletteMode) {
    renderer.setCamera(paletteEye, 0, 0.02);
    renderer.frame(time);
    renderer.clear();
    renderer.drawSky();
    renderer.drawWorld();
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
  hud,
  /** Deterministic mine/place helpers for the harness (same code paths). */
  mine: () => game.mineBlock(),
  place: () => game.placeBlock(),
  select: (id) => game.selectKind(id),
};

if (paletteMode) applyPalette();
requestAnimationFrame(draw);
