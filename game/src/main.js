// DWINDLE boot module: creates the renderer and, at this stage, renders a small
// debug block cluster so the WebGL path can be checked end to end. The world,
// player and interaction modules replace this scene in the next features.

import { createRenderer } from './renderer.js';

const canvas = document.getElementById('game');
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  window.__gameError = 'WebGL context lost';
});
const renderer = createRenderer(canvas);

const FACES = [
  { n: [1, 0, 0], q: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], q: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], q: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], q: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], q: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], q: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

function cubeMesh(blocks) {
  const out = [];
  for (const block of blocks) {
    const [bx, by, bz, r, g, b] = block;
    const shade = by > 0 ? 1 : 0.82;
    for (const face of FACES) {
      const quad = face.q;
      const indices = [0, 1, 2, 0, 2, 3];
      for (const i of indices) {
        const corner = quad[i];
        out.push(
          bx + corner[0], by + corner[1], bz + corner[2],
          face.n[0], face.n[1], face.n[2],
          r * shade, g * shade, b * shade, 0,
        );
      }
    }
  }
  return { vertices: new Float32Array(out) };
}

const turf = [0.36, 0.62, 0.42];
const soil = [0.47, 0.34, 0.27];
const stone = [0.42, 0.42, 0.49];
const blocks = [];
for (let x = -2; x <= 2; x++) {
  for (let z = -2; z <= 2; z++) {
    const d = Math.hypot(x, z);
    if (d > 2.3) continue;
    blocks.push([x, 0, z, ...turf]);
    if (d < 1.6) blocks.push([x, -1, z, ...soil]);
    if (d < 0.9) blocks.push([x, -2, z, ...stone]);
  }
}
blocks.push([0, -3, 0, 0.43, 0.92, 1.0]);
renderer.setMesh(cubeMesh(blocks));

const eye = [0, 2.6, 7.5];
let time = 0;
let last = performance.now();

function draw(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  time += dt;
  renderer.setCamera(eye, Math.sin(time * 0.25) * 0.35, -0.28);
  renderer.frame(time);
  renderer.clear();
  renderer.drawSky();
  renderer.drawWorld();
  renderer.drawHighlight([0, 0, 0], [1.0, 0.6, 0.3]);
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
window.__dwindleRenderer = renderer;
