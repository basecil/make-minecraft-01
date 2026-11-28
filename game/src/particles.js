// Break/collapse sparks. Small, deterministic and allocation-free in the hot
// path: particles live in a flat Float32Array the renderer can upload as-is.

import { BLOCKS } from './config.js';
import { hexToRgb } from './math.js';

const STRIDE = 7; // x y z  r g b  size

export class ParticleSystem {
  constructor(capacity = 600) {
    this.capacity = capacity;
    this.items = [];
    this.data = new Float32Array(capacity * STRIDE);
    this.seed = 0x2f6b1a3d;
  }

  random() {
    // mulberry32, so a staged screenshot always looks the same.
    this.seed = (this.seed + 0x6d2b79f5) >>> 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  clear() {
    this.items.length = 0;
  }

  /** A burst of coloured chips where a block was just mined. */
  spawnBreak(x, y, z, id, count = 15) {
    const block = BLOCKS[id] ?? BLOCKS[1];
    const rgb = hexToRgb(block.top ?? block.color);
    for (let i = 0; i < count; i++) {
      if (this.items.length >= this.capacity) this.items.shift();
      const tilt = 0.82 + this.random() * 0.36;
      this.items.push({
        x: x + 0.15 + this.random() * 0.7,
        y: y + 0.15 + this.random() * 0.7,
        z: z + 0.15 + this.random() * 0.7,
        vx: (this.random() - 0.5) * 4.6,
        vy: 1.4 + this.random() * 3.4,
        vz: (this.random() - 0.5) * 4.6,
        r: rgb[0] * tilt,
        g: rgb[1] * tilt,
        b: rgb[2] * tilt,
        size: 0.09 + this.random() * 0.09,
        life: 0.6 + this.random() * 0.5,
        ttl: 1.1,
      });
    }
  }

  /** Grey puff of dust for a block that broke loose from the rim. */
  spawnDust(x, y, z, count = 3) {
    for (let i = 0; i < count; i++) {
      if (this.items.length >= this.capacity) this.items.shift();
      this.items.push({
        x: x + 0.5, y: y + 0.5, z: z + 0.5,
        vx: (this.random() - 0.5) * 1.6,
        vy: -1 - this.random() * 1.4,
        vz: (this.random() - 0.5) * 1.6,
        r: 0.62, g: 0.55, b: 0.52,
        size: 0.14 + this.random() * 0.12,
        life: 0.8 + this.random() * 0.6,
        ttl: 1.4,
      });
    }
  }

  update(dt) {
    const items = this.items;
    let write = 0;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      p.vy -= 20 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.life -= dt;
      if (p.life > 0) items[write++] = p;
    }
    items.length = write;
  }

  /** Pack the live particles into the upload buffer. */
  get buffer() {
    const count = this.items.length;
    for (let i = 0; i < count; i++) {
      const p = this.items[i];
      const o = i * STRIDE;
      this.data[o] = p.x;
      this.data[o + 1] = p.y;
      this.data[o + 2] = p.z;
      this.data[o + 3] = p.r;
      this.data[o + 4] = p.g;
      this.data[o + 5] = p.b;
      this.data[o + 6] = p.size * Math.min(1, p.life / 0.35);
    }
    return { data: this.data, count };
  }
}
