// BEACH SHORTCUT — the tidal sandbar across the cape, in one place.
//
// GATE 4: the shortcut is real. This module owns WHERE it is, HOW WIDE the exposed sand is at
// the current water level, and WHAT it costs in grip/drag. track-surface.js asks it once per car
// per step, so the corridor is physics, not paint.
//
// GEOMETRY (measured, not guessed — see GATE4-DONE.md for the numbers)
// The seaside hairpin at the north cape bulges 26 m seaward of the racing line. At dead low
// water that bulge is a sandbar you can drive straight across instead of going around it:
//
//   main route   lap 0.238 -> 0.345 : 227.6 m of road, ~5.75 s corner-limited
//   sandbar cut                      : 194 m, ~4.3 s at firm-sand pace  => ~1.2-1.4 s a lap
//
// The cut lives entirely INSIDE one checkpoint interval (gates sit at 0.22 / 0.41 / 0.60 /
// 0.79), so the nearest-point track progress stays monotonic and lap counting is untouched.
// That constraint is why the bar is here and not across the harbour: a bigger cut would skip a
// gate and the lap manager would (correctly) refuse to count the lap.
//
// Tide behaviour (level = tide.level, 0 drained .. 1 full):
//   level <= OPEN_LEVEL       OPEN      broad firm sandbar, driveable at full pace
//   OPEN_LEVEL..FLOOD_LEVEL   NARROWING usable band shrinks, sand turns soft and slow
//   level >= FLOOD_LEVEL      FLOODED   standing water: grip collapses, drag spikes, a trap
// Everything is driven by `level`, never by the phase id, so a falling tide re-opens the bar
// automatically as the water recedes.

import { clamp } from './config.js';

/**
 * Corridor waypoints (world metres, racing order). Each is the racing line pushed seaward by
 * the local normal, so the corridor hugs the same cape the road curves around.
 * `t` is the lap fraction of the corresponding road point — used only for AI/probe lookup.
 */
export const CORRIDOR = [
  { x: -13.1, y: 16.2, t: 0.238 },   // leaves the road at hairpin turn-in
  { x: 23.2, y: 26.1, t: 0.257 },
  { x: 50.5, y: 43.6, t: 0.274 },
  { x: 59.5, y: 48.7, t: 0.293 },    // apex of the sandbar
  { x: 56.8, y: 79.1, t: 0.310 },
  { x: 56.1, y: 121.7, t: 0.329 },
  { x: 77.0, y: 156.6, t: 0.346 },   // rejoins on the hairpin exit
];

/** Tide thresholds on the 0..1 water level. */
export const SHORTCUT_LEVELS = {
  open: 0.34,      // below this the bar is fully exposed and firm
  flood: 0.66,     // at or above this the bar is standing water
};

/** Usable half-width of drivable sand, metres. */
const HALF_WIDTH_OPEN = 5.6;    // broad bar at dead low water
const HALF_WIDTH_TIGHT = 2.0;   // one-line squeeze as the water climbs

/**
 * Surface handed to the physics. `kind` matters: vehicle-physics.js treats only 'sand' and
 * 'verge' as offroad, and the open bar must NOT take the offroad top-speed cut — it is a
 * packed sandbar, not a dune. 'wetsand' and 'flooded' are genuinely slow.
 */
const FIRM = { grip: 0.96, drag: 0.03, kind: 'sandbar', label: 'FIRM SANDBAR' };
const SOFT = { grip: 0.55, drag: 0.34, kind: 'wetsand', label: 'WET SAND — SLOW' };
const DROWNED = { grip: 0.16, drag: 3.00, kind: 'flooded', label: 'FLOODED SANDS' };

const SAMPLES_PER_SPAN = 12;

let _path = null;

/** Catmull-Rom through CORRIDOR, resampled to a uniform polyline with arc length. */
export function shortcutPolyline() {
  if (_path) return _path;
  const P = CORRIDOR;
  const m = P.length;
  const raw = [];
  for (let i = 0; i < m - 1; i += 1) {
    const p0 = P[Math.max(0, i - 1)];
    const p1 = P[i];
    const p2 = P[i + 1];
    const p3 = P[Math.min(m - 1, i + 2)];
    for (let s = 0; s < SAMPLES_PER_SPAN; s += 1) {
      const u = s / SAMPLES_PER_SPAN;
      const u2 = u * u;
      const u3 = u2 * u;
      raw.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * u + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * u + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3),
      });
    }
  }
  raw.push({ x: P[m - 1].x, y: P[m - 1].y });

  const pts = [];
  let len = 0;
  for (let i = 0; i < raw.length; i += 1) {
    if (i > 0) len += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y);
    pts.push({ x: raw[i].x, y: raw[i].y, s: len });
  }
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const tx = b.x - a.x;
    const ty = b.y - a.y;
    const l = Math.hypot(tx, ty) || 1;
    pts[i].tx = tx / l;
    pts[i].ty = ty / l;
    pts[i].nx = -ty / l;
    pts[i].ny = tx / l;
    // lap fraction, interpolated from the waypoint tags
    const f = i / (pts.length - 1) * (m - 1);
    const k = Math.min(m - 2, Math.floor(f));
    const u = f - k;
    pts[i].lap = P[k].t + (P[k + 1].t - P[k].t) * u;
  }
  _path = { pts, length: len };
  return _path;
}

/** 1 = dead low and fully dry, 0 = flooded out. */
export function exposure(level) {
  const lv = clamp(level ?? 0, 0, 1);
  if (lv <= SHORTCUT_LEVELS.open) return 1;
  if (lv >= SHORTCUT_LEVELS.flood) return 0;
  return 1 - (lv - SHORTCUT_LEVELS.open) / (SHORTCUT_LEVELS.flood - SHORTCUT_LEVELS.open);
}

/** Usable half-width in metres at this level (0 when flooded out). */
export function halfWidth(level) {
  const e = exposure(level);
  if (e <= 0) return 0;
  return HALF_WIDTH_TIGHT + (HALF_WIDTH_OPEN - HALF_WIDTH_TIGHT) * e;
}

/** Grip/drag/label for the bar at this level. */
export function shortcutSurface(level) {
  const e = exposure(level);
  if (e <= 0) return { ...DROWNED, open: false };
  if (e >= 0.999) return { ...FIRM, open: true };
  const k = e;
  return {
    grip: SOFT.grip + (FIRM.grip - SOFT.grip) * k,
    drag: SOFT.drag + (FIRM.drag - SOFT.drag) * k,
    kind: k > 0.6 ? 'sandbar' : 'wetsand',
    label: k > 0.6 ? 'FIRM SANDBAR' : 'WET SAND — SLOW',
    open: true,
  };
}

/** Shortest distance from a point to the corridor, plus the arc fraction along it. */
export function corridorHit(x, y) {
  const { pts, length } = shortcutPolyline();
  let best = Infinity;
  let bestS = 0;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p = pts[i];
    const q = pts[i + 1];
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const seg = dx * dx + dy * dy;
    const u = seg === 0 ? 0 : clamp(((x - p.x) * dx + (y - p.y) * dy) / seg, 0, 1);
    const d = Math.hypot(x - (p.x + dx * u), y - (p.y + dy * u));
    if (d < best) {
      best = d;
      bestS = p.s + (q.s - p.s) * u;
    }
  }
  return { distance: best, s: bestS, t: length ? bestS / length : 0, length };
}

/**
 * Corridor state for a world position. `on` = the tyres are on the sandbar.
 * The last 3 m at each end taper onto the tarmac so entry/exit is a ramp, not a wall.
 */
export function shortcutAt(x, y, level) {
  const hit = corridorHit(x, y);
  const hw = halfWidth(level);
  const surf = shortcutSurface(level);
  const taper = clamp(Math.min(hit.t, 1 - hit.t) / 0.025, 0.4, 1);
  const usable = hw * taper;
  const on = usable > 0 && hit.distance <= usable;
  return {
    ...surf,
    on,
    t: hit.t,
    halfWidth: usable,
    bandDistance: hit.distance,
    off: Math.max(0, hit.distance - usable),
    length: hit.length,
  };
}

/** Lap fraction at corridor position t — lets the HUD/AI reason about where the cut is. */
export function lapFractionAt(t) {
  const { pts } = shortcutPolyline();
  const i = clamp(Math.round(t * (pts.length - 1)), 0, pts.length - 1);
  return pts[i].lap;
}

/**
 * Player-facing state, plain strings so nothing new has to be added to index.html: the phase
 * label, forecast line and grip readout already exist in the HUD.
 */
export function shortcutInfo(level, phaseId) {
  const e = exposure(level);
  const surf = shortcutSurface(level);
  const hw = halfWidth(level);
  let state;
  if (e <= 0) state = 'FLOODED';
  else if (phaseId === 'falling') state = e > 0.7 ? 'REOPENING' : 'DRAINING';
  else if (e < 0.62) state = 'NARROWING';
  else state = 'OPEN';

  const note = {
    FLOODED: 'Sandbar under water — go around the hairpin',
    DRAINING: `Sandbar draining — ${hw.toFixed(1)} m of soft sand, still slower than tarmac`,
    REOPENING: `Sandbar nearly back — ${hw.toFixed(1)} m, grip ${surf.grip.toFixed(2)}`,
    NARROWING: `Sandbar narrowing — ${hw.toFixed(1)} m usable, grip ${surf.grip.toFixed(2)}`,
    OPEN: `Sandbar open — ${hw.toFixed(1)} m of firm sand across the cape`,
  }[state];

  return {
    id: 'beach',
    state,
    open: state !== 'FLOODED',
    halfWidth: hw,
    exposure: e,
    grip: surf.grip,
    drag: surf.drag,
    label: surf.label,
    note,
    length: shortcutPolyline().length,
  };
}

/**
 * True when a position is on the drivable sandbar. Exported for main.js's road-edge wall:
 *
 *   for (const c of cars) {
 *     const idx = nearestIndex(track, c.x, c.y);
 *     const lat = lateralOffset(track, idx, c.x, c.y);
 *     if (onShortcutBar(c.x, c.y, tide.level)) continue;   // << add this line
 *     ...
 *   }
 *
 * Without it the soft wall at halfWidth + 3.5 m clamps every car back onto the tarmac and the
 * cut is geometrically unusable — the cape bulges 26 m seaward, so the corridor MUST be allowed
 * outside the road edge. This is the one unavoidable main.js change; everything else is a
 * one-argument addition.
 */
export function onShortcutBar(x, y, level) {
  const s = shortcutAt(x, y, level);
  return s.on;
}

/**
 * Corridor polyline for the renderer. road.js currently draws its own Gate 1 bezier from
 * (300,305) to (415,300); replace that path with this one so the painted sand matches the
 * physics:
 *
 *   import { shortcutDrawPath } from './shortcut.js';
 *   const mid = shortcutDrawPath();          // [{x,y}, ...]
 *
 * Everything else in drawShortcut (the hw/left/right ribbon build) already works off `mid`.
 */
export function shortcutDrawPath() {
  return shortcutPolyline().pts.map((p) => ({ x: p.x, y: p.y }));
}

/** Aim point and lateral width on the corridor, for the AI line hint. */
export function shortcutAim(t, level) {
  const { pts } = shortcutPolyline();
  const i = clamp(Math.round(t * (pts.length - 1)), 0, pts.length - 1);
  const hw = halfWidth(level);
  return { x: pts[i].x, y: pts[i].y, nx: pts[i].nx, ny: pts[i].ny, width: hw, ok: hw > 1.4, lap: pts[i].lap };
}
