// DWINDLE boot module (controller stage): renderer, seeded island, culled
// mesh and a first-person player. The run state machine arrives with the
// interaction features; for now the player is always live.

import { AIR, BLOCKS } from './config.js';
import { createRenderer } from './renderer.js';
import { findSpawn, generateIsland } from './world.js';
import { buildMesh, emitCube } from './mesh.js';
import { Player } from './player.js';
import { createInput } from './input.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 7) || 7;
const paletteMode = params.get('palette') === '1';

const canvas = document.getElementById('game');
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  window.__gameError = 'WebGL context lost';
});
const renderer = createRenderer(canvas);
const island = generateIsland(seed);
const player = new Player();
const spawn = findSpawn(island);
player.spawnAt(spawn.x, spawn.y, spawn.z, spawn.yaw);

if (paletteMode) {
  document.getElementById('title').hidden = true;
}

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

let builds = 0;
function rebuild() {
  builds++;
  const started = performance.now();
  const mesh = paletteMode ? withPaletteRow(buildMesh(island)) : buildMesh(island);
  const ms = performance.now() - started;
  renderer.setMesh(mesh);
  window.__dwindle.builds = builds;
  window.__dwindle.mesh = { faces: mesh.faces, vertices: mesh.vertices.length / 10, buildMs: ms };
  return mesh;
}

const input = createInput(canvas, {
  lock: () => input.requestLock(),
  mine: () => {},
  place: () => {},
});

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

  if (paletteMode) {
    renderer.setCamera(paletteEye, 0, 0.02);
  } else {
    const [dx, dy] = input.takeLook();
    if (dx || dy) player.look(dx, dy);
    player.update(dt, island, input.command());
    const eye = player.eye;
    renderer.setCamera(eye, player.yaw, player.pitch);
  }

  renderer.frame(time);
  renderer.clear();
  renderer.drawSky();
  renderer.drawWorld();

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
  island,
  seed,
  renderer,
  player,
  input,
  rebuild,
  fps: 0,
  frameMs: 0,
  builds: 0,
  mesh: null,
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
    if (cmd.look) player.look(cmd.look[0], cmd.look[1]);
    return player.update(dt, island, { forward: 0, strafe: 0, jump: false, ...cmd });
  },
  spawn,
};

rebuild();
requestAnimationFrame(draw);
