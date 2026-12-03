// DRIFT — the Gate 2 drift system. Observes the car the physics step already produced and turns
// raw slip into a readable, scoreable drift: angle, tier, chain multiplier, boost charge.
// It does not move the car; it explains it. That keeps the handling model honest (one place
// integrates the velocity) and lets the HUD/boost ride on a stable, tunable object.
//
// PUBLIC API
//   updateDrift(car, dt, surface) -> drift state (see shape below), also stored on car.drift
//   resetDrift(car)               -> zero the accumulator (call from main.js resetRace())
//   driftTierName(tier)           -> display label for the HUD
//   driftState(car)               -> read-only accessor that creates the object if absent
//
// WIRING (coordinator, main.js ~lines 162-166 — replaces the placeholder):
//   import { updateDrift, resetDrift } from './drift.js';
//   ...
//   const drift = updateDrift(player, dt, pSurf);
//   drifting = drift.drifting;              // bool, for HUD glow + boost
//   driftScore = drift.score;               // running total (replaces the module-level number)
//   boostPct = drift.boostPct;              // 0..100 charge
//   // and in resetRace(): resetDrift(player); driftScore = 0; boostPct = 0;
//
// The physics holds a committed powerslide at ~17-33 deg (see ALIGN/betaTarget in
// vehicle-physics.js), so 14 deg in / 9 deg out is the entry/exit gate, and the quality curve
// peaks at 28 deg — inside the range the car actually drives at, so a clean held drift scores
// well and a panicked 50 deg spin scores poorly.

export const DRIFT = {
  enterAngle: 0.24,      // ~14 deg slip to start scoring
  exitAngle: 0.16,       // ~9 deg slip to drop out (hysteresis stops flicker)
  minSpeed: 11,          // m/s (~40 km/h) — no scoring for car-park slides
  chainGrace: 0.6,       // seconds of clean slide before the chain is lost
  scoreRate: 34,         // points per second at perfect angle and full speed
  boostRate: 12,         // boost % per second while drifting
  boostDrain: 8,         // boost % per second while not drifting
  boostPenalty: 14,      // % burned when the chain breaks on a wall hit
  idealAngle: 0.47,      // rad (~27 deg): the angle a held powerslide actually sits at
  perfectWindow: 0.62,   // rad of slack around ideal before quality hits zero
};

const TIERS = [
  { at: 0.20, name: 'SLIDE', mult: 1.0 },
  { at: 0.36, name: 'DRIFT', mult: 1.6 },
  { at: 0.50, name: 'POWERSLIDE', mult: 2.4 },
  { at: 0.64, name: 'TIDELINE', mult: 3.4 },
];

function ensureDrift(car) {
  if (!car.drift) {
    car.drift = {
      active: false, angle: 0, score: 0, chain: 0, chainTimer: 0,
      multiplier: 1, tier: 0, boostPct: 0, best: 0, held: 0, surface: 'asphalt',
      drifting: false,       // alias kept for main.js's existing `drifting` variable
    };
  }
  return car.drift;
}

function tierFor(angle) {
  let t = 0;
  for (let i = 0; i < TIERS.length; i += 1) if (angle >= TIERS[i].at) t = i;
  return t;
}

/**
 * Advance the drift state one fixed step.
 * car: a vehicle from vehicle-physics (reads slipAngle/vx/vy/hitWall; moves nothing)
 * surface: the { kind, grip } object the step used — low grip drifts score higher.
 */
export function updateDrift(car, dt, surface) {
  const d = ensureDrift(car);
  const grip = surface && Number.isFinite(surface.grip) ? surface.grip : 1;
  d.surface = surface ? surface.kind : 'asphalt';

  const speed = Math.hypot(car.vx, car.vy);
  const angle = Math.abs(car.slipAngle || 0);

  // A slide on a low-grip surface is harder to hold and pays more.
  const difficulty = 1 + (1 - grip) * 0.7;

  const wasActive = d.active;
  if (!d.active) {
    d.active = angle >= DRIFT.enterAngle && speed >= DRIFT.minSpeed && !car.offroad;
  } else {
    d.active = angle >= DRIFT.exitAngle && speed >= DRIFT.minSpeed * 0.7 && !car.offroad;
  }

  if (d.active) {
    if (!wasActive) { d.chain = 0; d.chainTimer = 0; d.multiplier = 1; }
    d.held += dt;
    d.chainTimer = DRIFT.chainGrace;

    // Quality: 1.0 at the ideal held angle, 0 at the edge of the window or at 0 deg.
    const quality = Math.max(0, 1 - Math.abs(angle - DRIFT.idealAngle) / DRIFT.perfectWindow);
    const speedFactor = Math.min(1.2, speed / 34);

    d.angle = car.slipAngle;
    d.tier = tierFor(angle);
    d.multiplier = TIERS[d.tier].mult;

    d.score += DRIFT.scoreRate * quality * speedFactor * difficulty * d.multiplier * dt;
    d.boostPct = Math.min(100, d.boostPct + DRIFT.boostRate * difficulty * dt);
    d.best = Math.max(d.best, d.score);
    d.drifting = true;

    // Wall contact breaks the chain: you keep the banked points, you lose the multiplier.
    if (car.hitWall) {
      d.chainTimer = 0;
      d.multiplier = 1;
      d.tier = 0;
      d.active = false;
      d.drifting = false;
      d.boostPct = Math.max(0, d.boostPct - DRIFT.boostPenalty);
      car.driftBreak = 0.6;                 // flash timer for the HUD, read-only
    }
  } else {
    d.chainTimer = Math.max(0, d.chainTimer - dt);
    if (d.chainTimer === 0) {
      d.multiplier = 1;
      d.tier = 0;
      d.score = 0;                          // points only bank while the slide is alive
      d.held = 0;
    }
    d.boostPct = Math.max(0, d.boostPct - DRIFT.boostDrain * dt);
    d.angle = 0;
    d.drifting = false;
  }

  if (car.driftBreak) car.driftBreak = Math.max(0, car.driftBreak - dt);

  return d;
}

export function resetDrift(car) {
  const d = ensureDrift(car);
  d.active = false; d.drifting = false; d.angle = 0; d.score = 0; d.chain = 0;
  d.chainTimer = 0; d.multiplier = 1; d.tier = 0; d.boostPct = 0; d.held = 0;
  return d;
}

export function driftState(car) { return ensureDrift(car); }

export function driftTierName(tier) {
  return (TIERS[tier] || TIERS[0]).name;
}
