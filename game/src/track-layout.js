// TIDELINE COASTAL CIRCUIT: the closed racing loop as a sampled centreline.
//
// World coordinates are metres on a flat ground plane with +x east and +y south (north is -y).
// Rendering never touches these numbers directly; projection.js maps them to isometric screen
// space, so physics, lap logic and AI all stay in this stable frame.
//
// The circuit is ONE closed path through 15 anchor points, laid out to read as a coastline:
// a long start straight along the west shore, a fast sweep, the seaside hairpin at the north
// cape, an S-section through the dunes, the coastal bridge, the flood-prone harbour corner,
// the lighthouse turn on the east point, then the long high-speed run home.

/** Circuit anchors, in racing order. cur: 'easy' | 'mid' | 'hard' marks the corner class. */
export const ANCHORS = [
  { x: -120, y: 470, name: 'start straight', cur: 'easy' },
  { x: -120, y: 200, name: 'north sweep entry', cur: 'easy' },
  { x: -95, y: 65, name: 'fast sweeping corner', cur: 'mid' },
  { x: 5, y: 10, name: 'hairpin approach', cur: 'easy' },
  { x: 85, y: 40, name: 'seaside hairpin', cur: 'hard' },
  { x: 70, y: 150, name: 'S-section upper', cur: 'hard' },
  { x: 175, y: 205, name: 'S-section lower', cur: 'hard' },
  { x: 300, y: 215, name: 'coastal bridge', cur: 'easy' },
  { x: 425, y: 235, name: 'bridge exit', cur: 'mid' },
  { x: 500, y: 330, name: 'flood-prone corner', cur: 'hard' },
  { x: 560, y: 450, name: 'lighthouse turn', cur: 'hard' },
  { x: 455, y: 540, name: 'lighthouse exit', cur: 'mid' },
  { x: 300, y: 555, name: 'final high-speed run', cur: 'easy' },
  { x: 90, y: 560, name: 'final kink', cur: 'mid' },
  { x: -80, y: 545, name: 'start/finish', cur: 'easy' },
];

export const TRACK_WIDTH = 13;         // full road width in metres (arcade: ~3 lanes)
export const HALF_WIDTH = TRACK_WIDTH / 2;

/** Named sections, each a span of track distance as a fraction of the lap. */
export const SECTION_DEFS = [
  { id: 'start-straight', label: 'START STRAIGHT', from: 0.00, to: 0.09 },
  { id: 'north-sweep', label: 'NORTH SWEEP', from: 0.09, to: 0.20 },
  { id: 'seaside-hairpin', label: 'SEASIDE HAIRPIN', from: 0.20, to: 0.30 },
  { id: 's-section', label: 'DUNE S-SECTION', from: 0.30, to: 0.44 },
  { id: 'coastal-bridge', label: 'COASTAL BRIDGE', from: 0.44, to: 0.58 },
  { id: 'flood-corner', label: 'FLOOD CORNER', from: 0.58, to: 0.70 },
  { id: 'lighthouse-turn', label: 'LIGHTHOUSE TURN', from: 0.70, to: 0.84 },
  { id: 'final-run', label: 'FINAL RUN', from: 0.84, to: 1.00 },
];

const SAMPLE_STEP = 4;        // metres between samples
const CORNER_SMOOTH = 0.62;   // 0 = follow chords (sharp), 1 = full Catmull-Rom rounding

/** Uniform Catmull-Rom point, pulled toward the chord so corners stay tight enough to read. */
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const cx = 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
  const cy = 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
  const sx = p1.x + (p2.x - p1.x) * t;
  const sy = p1.y + (p2.y - p1.y) * t;
  return {
    x: sx + (cx - sx) * CORNER_SMOOTH,
    y: sy + (cy - sy) * CORNER_SMOOTH,
  };
}

/** Build the sampled centreline: points, tangents, normals, cumulative distance and curvature. */
export function buildTrack() {
  const dense = [];
  const n = ANCHORS.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = ANCHORS[(i - 1 + n) % n];
    const p1 = ANCHORS[i];
    const p2 = ANCHORS[(i + 1) % n];
    const p3 = ANCHORS[(i + 2) % n];
    const seg = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.max(6, Math.round(seg / 3));
    for (let s = 0; s < steps; s += 1) dense.push(catmull(p0, p1, p2, p3, s / steps));
  }

  const total = polylineLength(dense, true);
  const count = Math.max(64, Math.round(total / SAMPLE_STEP));
  const pts = resample(dense, count, total);

  const points = pts.map((p, i) => {
    const prev = pts[(i - 1 + count) % count];
    const next = pts[(i + 1) % count];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    return {
      x: p.x,
      y: p.y,
      tx: tx / len,
      ty: ty / len,
      nx: -ty / len,   // left-hand normal
      ny: tx / len,
      dist: 0,
      curv: 0,
    };
  });

  let acc = 0;
  for (let i = 0; i < count; i += 1) {
    points[i].dist = acc;
    acc += Math.hypot(points[(i + 1) % count].x - points[i].x, points[(i + 1) % count].y - points[i].y);
  }
  const length = acc;

  // Curvature from the turn of the tangent over a short arc, in radians per metre.
  for (let i = 0; i < count; i += 1) {
    const a = points[(i - 3 + count) % count];
    const b = points[(i + 3) % count];
    let d = Math.atan2(b.ty, b.tx) - Math.atan2(a.ty, a.tx);
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const arc = Math.max(1, Math.abs(b.dist - a.dist) || SAMPLE_STEP * 6);
    points[i].curv = Math.abs(d) / arc;
  }
  const smooth = points.map((p, i) => (p.curv + points[(i - 1 + count) % count].curv + points[(i + 1) % count].curv) / 3);
  smooth.forEach((c, i) => { points[i].curv = c; });

  const sections = SECTION_DEFS.map((s) => ({ ...s, fromDist: s.from * length, toDist: s.to * length }));

  return {
    points,
    count,
    length,
    step: length / count,
    sections,
    bounds: boundsOf(pts),
    startIndex: 0,
  };
}

function polylineLength(pts, closed) {
  let len = 0;
  for (let i = 0; i < pts.length - (closed ? 0 : 1); i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    len += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return len;
}

function resample(pts, count, total) {
  const step = total / count;
  const out = [];
  let target = 0;
  let acc = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    while (target <= acc + seg && out.length < count) {
      const t = seg === 0 ? 0 : (target - acc) / seg;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      target += step;
    }
    acc += seg;
  }
  while (out.length < count) out.push({ ...pts[0] });
  return out;
}

function boundsOf(pts) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY };
}

/** Index of the sample nearest a world point. */
export function nearestIndex(track, x, y) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < track.count; i += 1) {
    const p = track.points[i];
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/** Signed lateral offset in metres (positive = left of travel direction). */
export function lateralOffset(track, index, x, y) {
  const p = track.points[index];
  return (x - p.x) * p.nx + (y - p.y) * p.ny;
}

/** Section the car is in, by track distance. */
export function sectionAt(track, dist) {
  const d = ((dist % track.length) + track.length) % track.length;
  for (const s of track.sections) {
    if (d >= s.fromDist && d < s.toDist) return s;
  }
  return track.sections[0];
}
