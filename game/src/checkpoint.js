// Checkpoints: four ordered gates around the lap plus the start/finish gate geometry.
//
// A lap only counts when every gate is taken in order after the line, and a gate only counts
// when the car actually crosses it *forward* and on the road. Reversing over the line, or
// rejoining the track beyond a gate, therefore can never hand out a free lap.

export const CP_COUNT = 4;

/** Gate half-width (metres from the gate centre) a car must be inside to score the gate. */
const GATE_HALF = 9.5;

export function buildCheckpoints(track) {
  const cps = [];
  for (let i = 0; i < CP_COUNT; i += 1) {
    const frac = 0.22 + i * 0.19;
    const idx = Math.round((frac * track.count) % track.count);
    const p = track.points[idx];
    cps.push({
      order: i + 1,
      label: `CP${i + 1}`,
      index: idx,
      dist: p.dist,
      frac,
      x: p.x,
      y: p.y,
      nx: p.nx,
      ny: p.ny,
      tx: p.tx,
      ty: p.ty,
      halfWidth: GATE_HALF,
    });
  }
  return cps;
}

/** The start/finish gate: same shape as a checkpoint, at lap distance 0. */
export function buildStartGate(track) {
  const p = track.points[0];
  return {
    order: 0,
    label: 'START/FINISH',
    index: 0,
    dist: 0,
    frac: 0,
    x: p.x,
    y: p.y,
    nx: p.nx,
    ny: p.ny,
    tx: p.tx,
    ty: p.ty,
    halfWidth: GATE_HALF,
  };
}

/** Side of the gate plane the point is on: negative behind, positive past the line. */
export function gateSide(gate, x, y) {
  return (x - gate.x) * gate.tx + (y - gate.y) * gate.ty;
}

/**
 * Did the car cross gate `gate` between the previous and the current position?
 * Direction is signed along the gate tangent, so `forward` is true only when the car
 * travels the racing direction. Also requires the crossing point to be on the road.
 */
export function crossInfo(gate, prev, car, maxLateral) {
  const a = gateSide(gate, prev.x, prev.y);
  const b = gateSide(gate, car.x, car.y);
  if (!((a < 0 && b >= 0) || (a > 0 && b <= 0))) return null;
  const t = a === b ? 0 : a / (a - b);
  const px = prev.x + (car.x - prev.x) * t;
  const py = prev.y + (car.y - prev.y) * t;
  const dx = px - gate.x;
  const dy = py - gate.y;
  const lateral = dx * gate.nx + dy * gate.ny;
  const limit = maxLateral !== undefined ? maxLateral : gate.halfWidth;
  if (Math.abs(lateral) > limit) return null;
  if (Math.hypot(car.x - prev.x, car.y - prev.y) > 45) return null;
  return { forward: b > a, lateral, x: px, y: py };
}

/** Has the car crossed gate `cp` in either direction? (kept for existing callers) */
export function crossed(cp, prev, car) {
  return !!crossInfo(cp, prev, car);
}

/** Did the car cross gate `cp` while travelling the racing direction? */
export function crossedForward(cp, prev, car, maxLateral) {
  const info = crossInfo(cp, prev, car, maxLateral);
  return !!info && info.forward;
}
