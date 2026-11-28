// DWINDLE's block palette and tuning constants. Six named kinds, each with its
// own dusk/ember colour: three ordinary island materials, one warm ember, one
// dark basalt and the cyan heart-gem that ends the run.

export const AIR = 0;

export const TURF = 1;
export const SOIL = 2;
export const STONE = 3;
export const EMBER = 4;
export const BASALT = 5;
export const GEM = 6;

/**
 * Indexed by block id. `color` is the base, `top`/`side`/`bottom` are the
 * per-face colours (falling back to `color`), and `emissive` (0..1) makes a
 * kind glow through the shading.
 */
export const BLOCKS = [
  { id: AIR, key: 'air', name: 'Air', color: '#000000', emissive: 0, solid: false },
  { id: TURF, key: 'turf', name: 'Turf', color: '#5d8a52', top: '#7fae5e', side: '#537a4c', bottom: '#4a6b45', emissive: 0, solid: true },
  { id: SOIL, key: 'soil', name: 'Soil', color: '#6d4936', top: '#7b5139', side: '#644230', bottom: '#5a3b2b', emissive: 0, solid: true },
  { id: STONE, key: 'stone', name: 'Stone', color: '#6a6376', top: '#77707f', side: '#655e70', bottom: '#5b5565', emissive: 0, solid: true },
  { id: EMBER, key: 'ember', name: 'Ember', color: '#a9532f', top: '#bd6237', side: '#98462a', bottom: '#7e3820', emissive: 0.3, solid: true },
  { id: BASALT, key: 'basalt', name: 'Basalt', color: '#3a3244', top: '#463c52', side: '#352e3f', bottom: '#2b2535', emissive: 0, solid: true },
  { id: GEM, key: 'gem', name: 'Heart-gem', color: '#6ff2ff', top: '#a8faff', side: '#63e6f5', bottom: '#4fc9dd', emissive: 1, solid: true },
];

/** Kinds the player can hold: everything solid except the gem, which ends the run. */
export const HOLDABLE = [TURF, SOIL, STONE, EMBER, BASALT];

export const WORLD = {
  sizeX: 28,
  sizeZ: 28,
  sizeY: 26,
  /** Highest surface layer, before the centre dome. */
  surfaceY: 18,
  /** Distance from the centre where the island ends. */
  radius: 12.6,
  /** Depth of the central funnel that exposes the heart-gem. */
  craterDepth: 5,
  craterRadius: 3.5,
  /** Radius of the shaft at its floor, as a fraction of craterRadius. */
  craterFloor: 0.46,
};

/**
 * How much the island can lose before it is spent, in blocks. One mined block
 * costs exactly one unit, so this doubles as the percentage the HUD shows: at
 * 100 the island is whole, at 0 it is gone. Placing never adds units back.
 */
export const ISLAND_MASS = 100;

export const PLAYER = {
  width: 0.62,
  height: 1.76,
  eyeHeight: 1.6,
  walkSpeed: 4.6,
  accel: 28,
  friction: 12,
  jumpSpeed: 8.0,
  gravity: 24,
  reach: 6.2,
  killY: -26,
  spawnClearance: 2,
};

/** Mass thresholds at which a rim collapse fires, as percentages of the start. */
export const COLLAPSE_THRESHOLDS = [88, 76, 64, 52, 40, 30, 22, 15, 9, 4];

export const SHOT_SCENES = ['title', 'play', 'collapse', 'nearfall'];
