// The floating island: a seeded, layered voxel grid with a central funnel that
// exposes the heart-gem. Also the two twist operations on it — shrinkIsland()
// (threshold schedule) and collapseEdge() (peel a whole rim band into the void).

import { AIR, BASALT, BLOCKS, COLLAPSE_THRESHOLDS, EMBER, GEM, SOIL, STONE, TURF, WORLD } from './config.js';
import { createRng, fbm2, hash2 } from './random.js';

export class Island {
  constructor(seed, sizeX, sizeY, sizeZ) {
    this.seed = seed;
    this.sizeX = sizeX;
    this.sizeY = sizeY;
    this.sizeZ = sizeZ;
    this.data = new Uint8Array(sizeX * sizeY * sizeZ);
    this.center = [(sizeX - 1) / 2, (sizeZ - 1) / 2];
    this.gem = { x: 0, y: 0, z: 0 };
    this.solid = 0;
    this.massMax = 0;
    this.startSurface = WORLD.surfaceY;
  }

  index(x, y, z) {
    return x + this.sizeX * (z + this.sizeZ * y);
  }

  inBounds(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sizeX && y < this.sizeY && z < this.sizeZ;
  }

  get(x, y, z) {
    if (!this.inBounds(x, y, z)) return AIR;
    return this.data[this.index(x, y, z)];
  }

  isSolid(x, y, z) {
    const id = this.get(x, y, z);
    return id !== AIR && BLOCKS[id].solid;
  }

  set(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return;
    this.data[this.index(x, y, z)] = id;
  }

  /** Remove one block, keeping the solid count honest. Returns the old id. */
  mine(x, y, z) {
    const id = this.get(x, y, z);
    if (id === AIR) return AIR;
    this.set(x, y, z, AIR);
    if (BLOCKS[id].solid) this.solid--;
    return id;
  }

  /** Height of the highest solid block in a column, or -1 for an empty column. */
  groundHeight(x, z) {
    for (let y = this.sizeY - 1; y >= 0; y--) {
      if (this.isSolid(x, y, z)) return y;
    }
    return -1;
  }

  /** Distance from the island centre in columns, for rim ordering. */
  distance(x, z) {
    return Math.hypot(x - this.center[0], z - this.center[1]);
  }
}

/**
 * Build one island. The same seed always produces the same grid; the shape is a
 * wobbling circle, thicker at the centre, layered turf -> soil -> stone with a
 * basalt/ember core band, and a funnel carved into the middle that opens onto
 * the heart-gem.
 */
export function generateIsland(seed = 1) {
  const seed32 = seed >>> 0;
  const { sizeX, sizeY, sizeZ, surfaceY, radius, craterDepth, craterRadius } = WORLD;
  const island = new Island(seed32, sizeX, sizeY, sizeZ);
  const shapeSeed = (seed32 ^ 0x9e3779b9) >>> 0;
  const rng = createRng(seed32 ^ 0x51ed270b);
  const cx = island.center[0];
  const cz = island.center[1];
  const topAt = new Int16Array(sizeX * sizeZ).fill(-1);

  for (let z = 0; z < sizeZ; z++) {
    for (let x = 0; x < sizeX; x++) {
      const dx = x - cx;
      const dz = z - cz;
      const dist = Math.hypot(dx, dz);
      const angle = Math.atan2(dz, dx);
      // The rim wobbles with the angle so the outline is organic, never a disc.
      const wobble = fbm2(shapeSeed, Math.cos(angle) * 2.1 + 9.3, Math.sin(angle) * 2.1 + 4.7, 3);
      const reach = radius * (0.8 + 0.3 * wobble);
      if (dist > reach) continue;

      const edge = Math.min(1, Math.max(0, 1 - dist / reach));
      const dome = Math.pow(edge, 0.5) * 2.6;
      const bump = (fbm2(shapeSeed + 77, x * 0.3, z * 0.3, 3) - 0.5) * 2.4;
      const top = Math.min(sizeY - 2, Math.max(4, Math.round(surfaceY + dome + bump)));

      // Thin at the rim, thick at the centre: the floating rock tapers underneath.
      const thickness = Math.max(
        3,
        Math.round(3 + Math.pow(edge, 1.15) * 10.5 + (fbm2(shapeSeed + 211, x * 0.31, z * 0.31, 2) - 0.5) * 1.8),
      );
      const bottom = top - thickness + 1;
      topAt[z * sizeX + x] = top;

      for (let y = bottom; y <= top; y++) {
        const depth = top - y;
        let id;
        if (depth === 0) {
          id = TURF;
        } else if (depth <= 2) {
          id = SOIL;
        } else if (depth >= thickness - 2 && thickness > 4) {
          id = hash2(shapeSeed + 991, x * 7 + depth, z * 11) < 0.2 ? EMBER : BASALT;
        } else {
          id = STONE;
        }
        island.set(x, y, z, id);
      }
    }
  }

  // A warm ring of ember at the lip of the throat.
  const ci = Math.round(cx);
  const cj = Math.round(cz);
  const centerTop = topAt[cj * sizeX + ci] >= 0 ? topAt[cj * sizeX + ci] : surfaceY;

  for (let z = 0; z < sizeZ; z++) {
    for (let x = 0; x < sizeX; x++) {
      const dist = Math.hypot(x - cx, z - cz);
      if (dist > craterRadius + 0.95) continue;
      if (dist <= craterRadius - 0.15) continue;
      if (hash2(shapeSeed + 31, x, z) > 0.62) continue;
      const top = topAt[z * sizeX + x];
      if (top < 0) continue;
      for (let y = top; y >= top - 1; y--) {
        if (island.isSolid(x, y, z)) {
          island.set(x, y, z, EMBER);
          break;
        }
      }
    }
  }

  // Carve the funnel: wide at the surface, narrow at the gem.
  for (let depth = 0; depth < craterDepth; depth++) {
    const rAt = craterRadius * (1 - depth / (craterDepth + 0.5));
    const y = centerTop - depth;
    for (let z = 0; z < sizeZ; z++) {
      for (let x = 0; x < sizeX; x++) {
        if (Math.hypot(x - cx, z - cz) > rAt) continue;
        const top = topAt[z * sizeX + x];
        if (top < 0) continue;
        for (let yy = Math.min(top, y); yy >= y; yy--) island.set(x, yy, z, AIR);
      }
    }
  }

  // The heart-gem at the bottom of the throat, set in a basalt socket.
  const gemY = centerTop - craterDepth;
  island.gem = { x: ci, y: gemY, z: cj };
  island.set(ci, gemY, cj, GEM);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dz === 0) continue;
      const x = ci + dx;
      const z = cj + dz;
      if (!island.inBounds(x, gemY, z)) continue;
      if (!island.isSolid(x, gemY, z)) island.set(x, gemY, z, BASALT);
    }
  }
  if (!island.isSolid(ci, gemY - 1, cj)) island.set(ci, gemY - 1, cj, BASALT);

  let solid = 0;
  for (let i = 0; i < island.data.length; i++) if (island.data[i] !== AIR) solid++;
  island.solid = solid;
  island.massMax = solid;

  // A couple of ember sparkles in the crater walls keep the throat readable.
  for (let k = 0; k < 10; k++) {
    const x = ci + rng.int(-1, 1);
    const z = cj + rng.int(-1, 1);
    const y = gemY + rng.int(0, 2);
    if (island.get(x, y, z) === BASALT) island.set(x, y, z, EMBER);
  }

  return island;
}

/**
 * Peel the current outermost band of columns off the island, whole columns at a
 * time. Returns the removed blocks so the caller can animate them falling and
 * rebuild the mesh; the grid itself is already empty, so collision and meshing
 * see the loss on the next frame.
 */
export function collapseEdge(island, bandWidth = 0.85) {
  const { sizeX, sizeZ } = island;
  const cx = island.center[0];
  const cz = island.center[1];
  let farthest = 0;
  const columns = [];
  for (let z = 0; z < sizeZ; z++) {
    for (let x = 0; x < sizeX; x++) {
      const present = island.groundHeight(x, z) >= 0;
      const dist = Math.hypot(x - cx, z - cz);
      if (present && dist > farthest) farthest = dist;
      columns.push({ x, z, dist, present });
    }
  }
  if (farthest === 0) return { removed: [], columns: 0 };

  // The rim is the outermost band; its width scales so an early collapse is a
  // peel and a late one cuts deeper.
  const cut = Math.max(0.55, bandWidth * (1 + (1 - farthest / WORLD.radius) * 0.4));
  const limit = farthest - cut;
  const removed = [];
  let count = 0;

  for (const column of columns) {
    if (!column.present || column.dist < limit) continue;
    count++;
    for (let y = island.sizeY - 1; y >= 0; y--) {
      const id = island.get(column.x, y, column.z);
      if (id === AIR) continue;
      island.set(column.x, y, column.z, AIR);
      if (BLOCKS[id].solid) island.solid--;
      removed.push({ x: column.x, y, z: column.z, id });
    }
  }

  // Never take the gem with the rim; it lives at the centre, but guard anyway.
  if (island.get(island.gem.x, island.gem.y, island.gem.z) !== GEM) {
    island.set(island.gem.x, island.gem.y, island.gem.z, GEM);
    island.solid++;
  }
  return { removed, columns: count };
}

/**
 * Check the island's mass against the threshold schedule and collapse the rim
 * when a new threshold has been crossed. Called after every mineBlock().
 * Returns null when nothing collapses, else the collapse result plus the
 * threshold that fired.
 */
export function shrinkIsland(island, massPercent, collapsedThresholds) {
  let fired = null;
  for (const threshold of COLLAPSE_THRESHOLDS) {
    if (massPercent <= threshold && !collapsedThresholds.has(threshold)) {
      collapsedThresholds.add(threshold);
      fired = threshold;
      break;
    }
  }
  if (fired === null) return null;
  const result = collapseEdge(island);
  return { threshold: fired, ...result };
}
