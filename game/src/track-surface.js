// Surface classification: turns a world position into the grip/drag pair the physics reads.
//
// GATE 4: the tide now MOVES this surface. The soak level is a function of the water level
// (`level`, 0 = drained .. 1 = full), so one call site returns dry asphalt at low water, damp
// tarmac as it climbs, a soaked racing surface at high water, and a flooded hairpin.
//
// PHYSICS CONTRACT (unchanged, deliberately small)
//   surfaceGrip(zone, tideLevel) -> number            << the documented hook
//   surfaceAt(track, x, y, halfWidth, hint, level) -> { kind, grip, drag, label, ... }
//   floodBand(tideLevel) -> { from, to, grip, depth, label }
//   surfaceInfo(tideLevel) -> one summary object for the HUD and the AI
//
// INTEGRATION (coordinator — main.js is not mine to edit)
//   main.js already does:  const s = surfaceAt(track, c.x, c.y, halfWidth, idx)
//                          stepVehicle(c, input, s, dt)
// Appending the tide level is the only change needed, in BOTH loops (player and rivals):
//   const s = surfaceAt(track, c.x, c.y, halfWidth, idx, tide.level)
// Omit the argument and you get the old dry tide (0.08), so nothing breaks mid-migration.
// vehicle-physics.js already multiplies lateral grip by surface.grip and adds surface.drag, so
// handling changes the moment the argument appears. No physics edit is required.
//
// KIND NOTE: 'sandbar' and 'wetsand' are deliberately not 'sand' or 'verge'. vehicle-physics.js
// treats only those two as offroad (0.62 top speed, 0.7 accel); the open sandbar must be
// driveable flat out, so it carries its own kind. 'flooded' is slow through drag, not kind.

import { nearestIndex, lateralOffset } from './track-layout.js';
import { clamp } from './config.js';
import { shortcutAt, shortcutInfo, SHORTCUT_LEVELS } from './shortcut.js';

export const SURFACES = {
  asphalt: { kind: 'asphalt', grip: 1.0, drag: 0.02, label: 'DRY ASPHALT' },
  damp: { kind: 'damp', grip: 0.86, drag: 0.035, label: 'DAMP ASPHALT' },
  wet: { kind: 'wet', grip: 0.64, drag: 0.06, label: 'WET ASPHALT' },
  flooded: { kind: 'flooded', grip: 0.36, drag: 0.24, label: 'FLOODED TARMAC' },
  sandbar: { kind: 'sandbar', grip: 0.94, drag: 0.03, label: 'FIRM SANDBAR' },
  sand: { kind: 'sand', grip: 0.42, drag: 0.34, label: 'BEACH SAND' },
  verge: { kind: 'verge', grip: 0.55, drag: 0.5, label: 'COASTAL VERGE' },
};

/**
 * GATE 4 HOOK — the whole tide-grip story as one function.
 * zone:      a SURFACES key: 'asphalt' | 'damp' | 'wet' | 'flooded' | 'sandbar' | 'sand' | 'verge'
 * tideLevel: 0..1 water level from tide.js
 * returns:   the grip multiplier vehicle-physics.js applies to lateral velocity decay.
 *
 * Asphalt is the interesting case: dry tarmac peaks at 1.00 and is progressively soaked down to
 * ~0.72 at high water. A low tide is genuinely the fast tide — that is what makes the tide a
 * strategy rather than a HUD ornament.
 */
export function surfaceGrip(zone, tideLevel) {
  const lv = clamp(tideLevel ?? 0, 0, 1);
  switch (zone) {
    case 'asphalt': return 1.0 - 0.28 * clamp((lv - 0.15) / 0.85, 0, 1);
    case 'damp': return 0.92 - 0.14 * lv;
    case 'wet': return 0.66 - 0.30 * lv;
    case 'flooded': return 0.44 - 0.14 * lv;
    case 'sandbar': return 0.96 - 0.60 * clamp((lv - 0.15) / 0.5, 0, 1);    case 'sand': return 0.50 - 0.10 * lv;
    case 'verge': return 0.58 - 0.12 * lv;
    default: return 1.0 - 0.28 * lv;
  }
}

/** Flood-prone harbour corner, by lap fraction. */
const BAND_CORE = { from: 0.575, to: 0.712 };
const BAND_MAX = { from: 0.548, to: 0.746 };

/**
 * The wet band around the flooded hairpin. At LOW it is the gentle damp band the Gate 1 shots
 * show; as water rises it spreads toward BAND_MAX and its grip collapses. This is the tide
 * penalty that lands on the MAIN route, so the player feels the tide even without the sandbar.
 */
export function floodBand(tideLevel) {
  const lv = clamp(tideLevel ?? 0, 0, 1);
  const k = clamp((lv - 0.28) / 0.67, 0, 1);   // 0 = tight damp band, 1 = fully flooded
  return {
    from: BAND_CORE.from + (BAND_MAX.from - BAND_CORE.from) * k,
    to: BAND_CORE.to + (BAND_MAX.to - BAND_CORE.to) * k,
    spread: k,
    depth: k,
    grip: surfaceGrip('wet', lv),
    label: k > 0.55 ? 'FLOODED HAIRPIN' : k > 0.15 ? 'WET HAIRPIN' : 'DAMP HAIRPIN',
  };
}

/** Gate 1 compatibility: the sand patch the old static shortcut used. */
export const SAND_ZONE = { x: 372, y: 300, r: 66 };

// ---------------------------------------------------------------------------------------
// TIDE STATE PUSH
// tide.js calls setTideLevel() every sim step (it is the module that owns the clock), so every
// surfaceAt() call below sees the live water level without main.js having to pass anything.
// This is why the tide already changes handling before the coordinator touches main.js; the
// explicit `level` argument, when supplied, still wins. Pass-level = preferred long term.
// ---------------------------------------------------------------------------------------
let _tideLevel = 0.08;

/** Called by tide.js on every update. Clamped, so a bad value can never poison the grip curve. */
export function setTideLevel(level) {
  _tideLevel = clamp(level ?? 0, 0, 1);
  return _tideLevel;
}

/** The live water level the surface model is using. Handy for the HUD and for tests. */
export function currentTideLevel() { return _tideLevel; }

/**
 * Classify a position. `hint` is the previous track index (kept for signature compatibility).
 * `level` is the tide water level; default 0.08 preserves the old dry-tide behaviour.
 */
export function surfaceAt(track, x, y, halfWidth, hint, level) {
  const lv = clamp(level ?? _tideLevel, 0, 1);
  const idx = nearestIndex(track, x, y);
  const lat = lateralOffset(track, idx, x, y);
  const frac = track.points[idx].dist / track.length;
  const onRoad = Math.abs(lat) <= halfWidth;

  // --- sandbar cut: real corridor, width and grip driven by the water level ------------
  const bar = shortcutAt(x, y, lv);
  if (bar.on) {
    return {
      kind: bar.kind,
      grip: bar.grip,
      drag: bar.drag,
      label: bar.label,
      lat, idx, frac,
      onRoad: false,
      shortcut: true,
      tideLevel: lv,
    };
  }
  // Standing water over the bar: aquaplaning, not driving. Only claim a car actually inside the
  // corridor footprint, so traffic on the main road is not penalised twice.
  if (bar.halfWidth === 0 && bar.bandDistance <= 5.5 && bar.t > 0.08 && bar.t < 0.92) {
    return {
      kind: 'flooded',
      grip: bar.grip,
      drag: bar.drag,
      label: bar.label,
      lat, idx, frac,
      onRoad: false,
      shortcut: true,
      tideLevel: lv,
    };
  }

  // --- flood-prone hairpin: the band grows and soaks as the water climbs ---------------
  const band = floodBand(lv);
  if (frac > band.from && frac < band.to) {
    return {
      kind: band.depth > 0.55 ? 'flooded' : 'wet',
      grip: band.grip,
      drag: 0.05 + band.depth * 0.15,
      label: band.label,
      lat, idx, frac,
      tideLevel: lv,
    };
  }

  if (!onRoad) {
    // Just off the tarmac is catchable verge; further out is scenery.
    return Math.abs(lat) < halfWidth + 7
      ? { ...SURFACES.verge, grip: surfaceGrip('verge', lv), lat, idx, frac, tideLevel: lv }
      : { ...SURFACES.verge, grip: surfaceGrip('verge', lv) * 0.62, drag: 0.95, lat, idx, frac, tideLevel: lv };
  }

  // --- main road: dry at low water, soaked at high water ------------------------------
  const grip = surfaceGrip('asphalt', lv);
  return {
    kind: grip > 0.93 ? 'asphalt' : 'damp',
    grip,
    drag: 0.02 + lv * 0.03,
    label: grip > 0.93 ? 'DRY ASPHALT' : grip > 0.80 ? 'DAMP ASPHALT' : 'WET ASPHALT',
    lat, idx, frac,
    tideLevel: lv,
  };
}

/** One summary object for the HUD and the AI. State only — draws nothing. */
export function surfaceInfo(tideLevel) {
  const lv = clamp(tideLevel ?? 0, 0, 1);
  const band = floodBand(lv);
  return {
    level: lv,
    roadGrip: surfaceGrip('asphalt', lv),
    bandGrip: band.grip,
    band,
    shortcut: shortcutInfo(lv, null),
    wetness: clamp((lv - 0.15) / 0.75, 0, 1),
  };
}

export { SHORTCUT_LEVELS };
