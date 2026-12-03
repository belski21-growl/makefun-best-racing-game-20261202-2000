// TIDELINE: shared constants. World units are metres; screen units are CSS pixels.

export const VIEW = { w: 1280, h: 720 };

// Isometric projection basis (dimetric: the two ground axes foreshorten differently so the
// world reads as a tilted board rather than a flat map).
export const ISO = {
  ax: 0.72,   // screen-x per metre of (x - y)
  ay: 0.42,   // screen-y per metre of (x + y)
  az: 0.86,   // screen-y per metre of height (elevation)
};

export const CAM = {
  zoomMin: 13.2,
  zoomMax: 16.5,
  zoomBase: 15.0,
  lead: 0.40,        // seconds of velocity the camera looks ahead
  follow: 5.6,       // position smoothing (per second)
  lookSmooth: 1.6,
  anchorY: 0.575,    // player sits just below centre: more road ahead than behind
};

export const CAR = {
  accel: 26,          // m/s^2 at full throttle from standstill
  brake: 42,
  reverseAccel: 12,
  topSpeed: 68,       // m/s (~245 km/h)
  reverseTop: 14,
  drag: 0.42,
  rollDrag: 0.55,
  steerRate: 2.35,    // rad/s at the reference speed
  steerRef: 26,
  gripDry: 7.6,       // lateral velocity decay per second
  gripWet: 4.4,
  gripSand: 2.6,
  offroadDrag: 2.2,
  wheelbase: 2.72,
  length: 4.55,
  width: 1.98,
};

export const RACE = { laps: 3, timer: 90 };

export const PALETTE = {
  deep: '#062c3d',
  mid: '#0d5a6b',
  shallow: '#2fa9a6',
  foam: '#eafaf5',
  sand: '#f2d69c',
  sandDark: '#d2a96e',
  grass: '#2f6540',
  grassDark: '#1b432c',
  rock: '#71706a',
  rockDark: '#4a4842',
  // DRY asphalt is PALE grey (reads pale under the warm key light); wet asphalt is the dark one.
  asphalt: '#d7dbde',
  asphaltDark: '#b4b9bd',
  asphaltWet: '#2f363e',
  line: '#f2f4ee',
  curbA: '#e8503a',
  curbB: '#f4f1e6',
  gold: '#ffb44a',
  cyan: '#4be3e0',
  coral: '#ff6a4d',
  shadow: 'rgba(3, 16, 22, 0.34)',
};

// Deterministic pseudo-random in [0,1): scenery placement must not shimmer between frames.
export function rand(seed) {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function damp(a, b, rate, dt) { return lerp(a, b, 1 - Math.exp(-rate * dt)); }
