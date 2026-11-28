// DWINDLE boot module: creates the renderer, generates a seeded island and
// renders it. At this stage every block emits all six faces (no culling yet);
// the meshing feature replaces this with a hidden-face-culled chunk mesh.

import { BLOCKS } from './config.js';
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

function naiveMesh(island) {
  const out = [];
  const { sizeX, sizeY, sizeZ } = island;
  for (let y = 0; y < sizeY; y++) {
    for (let z = 0; z < sizeZ; z++) {
      for (let x = 0; x < sizeX; x++) {
        const id = island.get(x, y, z);
        if (id === 0) continue;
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
    }
  }
  return { vertices: new Float32Array(out) };
}

const island = generateIsland(seed);
renderer.setMesh(naiveMesh(island));
renderer.state.fogNear = 30;
renderer.state.fogFar = 120;

const eye = [13.5, 31, 47.5];
let time = 0;
let last = performance.now();

function draw(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  time += dt;
  renderer.setCamera(eye, 0.04, -0.29);
  renderer.frame(time);
  renderer.clear();
  renderer.drawSky();
  renderer.drawWorld();
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);

window.__dwindle = { island, seed };
