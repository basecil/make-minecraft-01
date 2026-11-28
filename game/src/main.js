// DWINDLE boot module: creates the renderer, generates a seeded island and
// renders it. At this stage every block emits all six faces (no culling yet);
// the meshing feature replaces this with a hidden-face-culled chunk mesh.

import { AIR, BLOCKS } from './config.js';
import { createRenderer } from './renderer.js';
import { generateIsland } from './world.js';
import { hexToRgb } from './math.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 7) || 7;

const canvas = document.getElementById('game');
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  window.__gameError = 'WebGL context lost';
});
const renderer = createRenderer(canvas);

const FACES = [
  { n: [1, 0, 0], key: 'side', q: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], key: 'side', q: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], key: 'top', q: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], key: 'bottom', q: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], key: 'side', q: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], key: 'side', q: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

const PALETTE = BLOCKS.map((b) => ({
  top: hexToRgb(b.top ?? b.color),
  side: hexToRgb(b.side ?? b.color),
  bottom: hexToRgb(b.bottom ?? b.color),
  emissive: b.emissive ?? 0,
  solid: b.solid,
}));

function pushBlock(out, x, y, z, id) {
  const p = PALETTE[id];
  for (const face of FACES) {
    const color = p[face.key];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const c = face.q[i];
      out.push(
        x + c[0], y + c[1], z + c[2],
        face.n[0], face.n[1], face.n[2],
        color[0], color[1], color[2], p.emissive,
      );
    }
  }
}

function naiveMesh(island) {
  const out = [];
  const { sizeX, sizeY, sizeZ } = island;
  for (let y = 0; y < sizeY; y++) {
    for (let z = 0; z < sizeZ; z++) {
      for (let x = 0; x < sizeX; x++) {
        const id = island.get(x, y, z);
        if (id === 0) continue;
        pushBlock(out, x, y, z, id);
      }
    }
  }
  paletteRow(out);
  return { vertices: new Float32Array(out) };
}

/**
 * One block of every named kind in a straight row in the sky, so the six
 * palette colours can be compared in a single render (?palette=1 frames it).
 */
function paletteRow(out) {
  const ids = BLOCKS.filter((b) => b.id !== AIR).map((b) => b.id);
  ids.forEach((id, i) => pushBlock(out, 7 + i * 1.7, 24, 34, id));
  return { count: ids.length, span: ids.length * 1.7 };
}

const island = generateIsland(seed);
renderer.setMesh(naiveMesh(island));
renderer.state.fogNear = 30;
renderer.state.fogFar = 120;

const paletteMode = params.get('palette') === '1';
const eye = paletteMode ? [12.0, 25.2, 40.6] : [13.5, 31, 47.5];
const look = paletteMode ? [0, 0.02] : [0.04, -0.29];
let time = 0;
let last = performance.now();

function draw(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  time += dt;
  renderer.setCamera(eye, look[0], look[1]);
  renderer.frame(time);
  renderer.clear();
  renderer.drawSky();
  renderer.drawWorld();
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);

// A machine-checkable statement of the palette: ids, names and the exact
// per-face colours the mesher feeds the shader.
window.__dwindle = {
  island,
  seed,
  renderer,
  project: (p) => renderer.project(p),
  paletteCenters: BLOCKS.filter((b) => b.id !== AIR).map((b, i) => [7 + i * 1.7 + 0.5, 24.5, 34.6]),
  blocks: BLOCKS.filter((b) => b.id !== AIR).map((b, i) => ({
    id: b.id,
    name: b.name,
    color: b.color,
    faces: [PALETTE[b.id].top, PALETTE[b.id].side, PALETTE[b.id].bottom].map(
      (c) => c.map((v) => Math.round(v * 255)).join(','),
    ),
  })),
};
