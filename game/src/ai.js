// The AI field: five rivals with distinct profiles. Each one plans corner speed from the
// curvature ahead, holds its own lane inside the road, gives room to a car it is catching, and
// reverses out if it gets beached.
//
// TIDE-AWARE LINE: pass the live tide as the 4th argument of rivalInput(car, track, dt, tide),
// or register a provider once with setTideProvider(fn). With neither, the AI drives the dry
// line. Tide never overrides safety: it only shifts the lane, and it is scaled down when grip
// is already good.
//
// INTEGRATION: main.js needs nothing beyond the existing call. Optional helpers below:
//   registerField(cars)        — traffic awareness for the whole field (player included)
//   setTideProvider(() => tideInfo(tide))  — tide-aware lines

import { placeOnTrack, components, speedOf } from './vehicle-physics.js';
import { nearestIndex, lateralOffset } from './track-layout.js';
import { clamp, rand } from './config.js';

/**
 * Six-car grid profiles. `lane` is the nominal offset from the centreline (metres, + = left),
 * `wander` the amplitude of the slow weave, `brakeLook` how far ahead the car reads curvature,
 * `skill` the fraction of the corner limit it dares, `caution` how much it lifts when wet.
 */
export const RIVALS = [
  {
    id: 'ace', name: 'ACE MERIDIAN', paint: '#2b6fd6', trim: '#9fd4ff', number: '3',
    skill: 0.99, lane: -3.2, aggression: 0.85, brakeLook: 22, wander: 1.1, caution: 0.9, body: "f1",
  },
  {
    id: 'luna', name: 'LUNA REEF', paint: '#e0a12c', trim: '#ffe3a0', number: '9',
    skill: 0.945, lane: 3.0, aggression: 0.55, brakeLook: 26, wander: 0.8, caution: 0.7, body: "tourer",
  },
  {
    id: 'kade', name: 'KADE SUTRO', paint: '#7a4fd0', trim: '#cfc2ff', number: '4',
    skill: 0.93, lane: -1.4, aggression: 0.95, brakeLook: 17, wander: 1.5, caution: 1.0, body: "drift",
  },
  {
    id: 'mira', name: 'MIRA HALO', paint: '#1fa98a', trim: '#a8ffe4', number: '6',
    skill: 0.905, lane: 1.6, aggression: 0.6, brakeLook: 24, wander: 0.6, caution: 0.6, body: "proto",
  },
  {
    id: 'rook', name: 'ROOK VALE', paint: "#e84393", trim: "#ffd1e8", number: '8',
    skill: 0.875, lane: 0.4, aggression: 0.4, brakeLook: 30, wander: 1.0, caution: 1.1, body: "nascar",
  },
];

/** Hard bound on how far off the centreline the AI will aim, inside the 6.5 m half-width. */
const LANE_LIMIT = 4.2;
/** Nominal grid slot offsets, so six cars do not share one column. */
export const GRID_LANES = [-3.4, 3.4, -1.7, 1.7, 0];

let tideProvider = null;
/** Register a function returning a tide object or tide id ({ id } / string). */
export function setTideProvider(fn) { tideProvider = fn; }

/** Module-level field registry so rivals avoid each other without main.js changes. */
const FIELD = [];
export function registerField(cars) {
  FIELD.length = 0;
  for (const c of cars) FIELD.push(c);
  return FIELD;
}

export function makeRival(def, track, dist, lateral) {
  const car = {
    id: def.id,
    name: def.name,
    paint: def.paint,
    trim: def.trim,
    number: def.number,
    body: def.body,
    x: 0, y: 0, angle: 0, vx: 0, vy: 0,
    steer: 0, wheelSpin: 0, bodyRoll: 0, bodyPitch: 0, slip: 0, grip: 1,
    surface: 'asphalt', offroad: false, bump: 0,
    isPlayer: false,
    ai: {
      target: lateral !== undefined ? lateral : def.lane,
      phase: rand(dist * 3.7) * 6.28,
      skill: def.skill,
      aggression: def.aggression || 0.5,
      brakeLook: def.brakeLook || 22,
      wander: def.wander || 1,
      caution: def.caution || 1,
      dist,
      stuck: 0,
      reverse: 0,
      dodge: 0,
      tideChoice: 0,
    },
  };
  placeOnTrack(car, track, dist, car.ai.target, 0);
  return car;
}

/** Corner speed the AI wants at a sample, from curvature alone. */
function targetSpeedAt(track, idx) {
  const c = track.points[idx].curv;
  const soft = 1 / (1 + c * 210);
  return 26 + 44 * soft;
}

/** Slowest corner speed inside the braking window: brake before the apex, not in it. */
function cornerLimit(track, idx, look) {
  let worst = 999;
  const n = Math.max(4, look | 0);
  for (let k = 0; k <= n; k += 2) {
    const s = targetSpeedAt(track, (idx + k) % track.count);
    if (s < worst) worst = s;
  }
  return worst;
}

/** Normalise whatever the caller hands in as tide into an id string, or null. */
export function tideIdOf(tide) {
  let t = tide;
  if (!t && tideProvider) { try { t = tideProvider(); } catch { t = null; } }
  if (!t) return null;
  if (typeof t === 'string') return t;
  if (t.id) return t.id;
  return null;
}

/** Nearest car ahead, inside a narrow cone. Returns { gap, side } or null. */
function carAhead(car, radius) {
  const field = FIELD.length ? FIELD : (car.ai.field || null);
  if (!field) return null;
  const c = Math.cos(car.angle), s = Math.sin(car.angle);
  let best = null;
  let bestGap = radius;
  for (const o of field) {
    if (o === car) continue;
    const dx = o.x - car.x, dy = o.y - car.y;
    const along = dx * c + dy * s;
    const side = -dx * s + dy * c;
    if (along > 0.5 && along < bestGap && Math.abs(side) < 2.4) {
      bestGap = along;
      best = { gap: along, side, car: o };
    }
  }
  return best;
}

/** Synthetic input for stepVehicle. */
export function rivalInput(car, track, dt, tide) {
  const ai = car.ai;
  const idx = nearestIndex(track, car.x, car.y);
  const lat = lateralOffset(track, idx, car.x, car.y);

  // Look a little ahead: the further off-line, the shorter the look-ahead.
  const look = Math.round(9 + Math.abs(lat) * 0.5);
  const aim = track.points[(idx + look) % track.count];

  // --- lane: own slot + slow weave + tide + a dodge around the car in front ---
  ai.phase += dt * 0.22;
  let laneTarget = ai.target + Math.sin(ai.phase) * ai.wander;

  const id = tideIdOf(tide);
  if (id) {
    // High tide: the flood corner is slick, so hug the inside. Low tide: run wide for the
    // sand line. The shift is halved on good grip, so the tide never ruins a dry lap.
    const want = (id === 'high' || id === 'HIGH TIDE') ? -1.4
      : (id === 'low' || id === 'LOW TIDE') ? 1.6 : 0;
    ai.tideChoice += (want - ai.tideChoice) * Math.min(1, dt * 0.6);
    laneTarget += ai.tideChoice * ai.caution * (1.15 - clamp(car.grip, 0.4, 1));
  }

  const ahead = carAhead(car, 14);
  if (ahead) {
    // Pull to the side with more room; a timid car yields more than an aggressive one.
    const room = lat > 0 ? -1 : 1;
    const push = clamp((14 - ahead.gap) / 14, 0, 1) * (1.8 - ai.aggression * 0.7);
    ai.dodge += (room * push - ai.dodge) * Math.min(1, dt * 4);
  } else {
    ai.dodge += (0 - ai.dodge) * Math.min(1, dt * 1.6);
  }
  laneTarget += ai.dodge;
  laneTarget = clamp(laneTarget, -LANE_LIMIT, LANE_LIMIT);

  const tx = aim.x + aim.nx * laneTarget;
  const ty = aim.y + aim.ny * laneTarget;

  const want = Math.atan2(ty - car.y, tx - car.x);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  const steer = clamp(diff * 2.6, -1, 1);

  // Brake for the worst corner inside this profile's window; less grip = more braking.
  const limit = cornerLimit(track, idx + Math.round(look * 0.5), ai.brakeLook);
  const gripK = clamp(car.grip, 0.42, 1);
  const target = limit * ai.skill * (0.8 + 0.2 * gripK);

  const { fwd } = components(car);
  let throttle = fwd < target ? 1 : fwd > target + 5 ? -0.8 : 0.2;

  // --- recover from a wall or a spin: reverse out, then rejoin ---
  const spd = speedOf(car);
  if (spd < 2.2) ai.stuck += dt; else ai.stuck = Math.max(0, ai.stuck - dt * 2);
  if (ai.stuck > 1.1) ai.reverse = 0.9;
  if (ai.reverse > 0) {
    ai.reverse -= dt;
    return { throttle: -0.85, steer: clamp(-steer * 0.8, -1, 1), handbrake: false };
  }

  // Never drive through the car in front: ease off, do not stamp on the brakes.
  if (ahead && ahead.gap < 6.0 && Math.abs(ahead.side) < 1.9) {
    const gap = clamp(ahead.gap / 6.0, 0, 1);
    throttle = Math.min(throttle, gap < 0.5 ? -0.35 : 0.15);
  }

  return { throttle, steer, handbrake: false };
}

export { speedOf };
