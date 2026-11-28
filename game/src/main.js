// DWINDLE boot module (meshing stage): creates the renderer, generates a
// seeded island and renders it through the hidden-face-culled chunk mesher.
// The mesh is built once here; the game rebuilds it only when the grid changes.

import { AIR, BLOCKS } from './config.js';
import { createRenderer } from './renderer.js';
import { generateIsland } from './world.js';
import { buildMesh, emitCube } from './mesh.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 7) || 7;

const canvas = document.getElementById('game');
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  window.__gameError = 'WebGL context lost';
});
const renderer = createRenderer(canvas);

const island = generateIsland(seed);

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

const paletteMode = params.get('palette') === '1';

/** Time one full mesh build so the harness can prove meshing is off-frame. */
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

const eye = paletteMode ? [12.0, 25.2, 40.6] : [13.5, 31, 47.5];
const look = paletteMode ? [0, 0.02] : [0.04, -0.29];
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
  frames++;
  renderer.setCamera(eye, look[0], look[1]);
  renderer.frame(time);
  renderer.clear();
  renderer.drawSky();
  renderer.drawWorld();
  cpuTotal += performance.now() - started;
  cpuFrames++;
  if (now - fpsAt > 500) {
    fps = (frames * 1000) / (now - fpsAt);
    window.__dwindle.fps = fps;
    // Average JS+submit time per frame: what the game loop itself costs. GPU
    // raster time is not in here, which is the honest way to judge a scene
    // this small under software WebGL.
    window.__dwindle.frameMs = cpuTotal / Math.max(cpuFrames, 1);
    frames = 0;
    cpuTotal = 0;
    cpuFrames = 0;
    fpsAt = now;
  }
  requestAnimationFrame(draw);
}

// A machine-checkable statement of the render state: the palette table, the
// mesh cost, the projection helper the harness aims with, and live fps.
window.__dwindle = {
  island,
  seed,
  renderer,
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
};

rebuild();
requestAnimationFrame(draw);
