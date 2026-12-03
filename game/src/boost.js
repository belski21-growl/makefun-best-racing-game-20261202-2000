// GATE 5 — DRIFT CHARGE + BOOST.
//
// Replaces the main.js placeholder (`driftScore += slip * spd * dt * 12` and
// `boostPct = clamp(boostPct + ...)`) with a real, scored system:
//
//   controlled drift  -> charge (0..100) + drift score + combo chain
//   SHIFT (boost)     -> burns charge for forward thrust above the car's own top speed
//   sloppy / spinning -> little charge, chain broken, score decays
//
// The module never touches rendering or input mapping. main.js feeds it the car, the surface
// and two flags, then applies the returned thrust with applyBoostImpulse().
//
// INTEGRATION (see GATE5-DONE.md):
//   const boostSys = makeBoost();
//   simStep: after stepVehicle(player, ...)
//     updateBoost(boostSys, player, { handbrake, boosting: input.held.boost, surface: pSurf }, dt);
//     applyBoostImpulse(player, boostSys, dt);
//   HUD: driftScore = boostSys.driftScore; boostPct = boostSys.charge;
//        drafting stays drafting.js; drain boostSys.events for toasts.
//   resetRace(): resetBoost(boostSys);

import { CAR, clamp } from './config.js';

export const BOOST = {
  max: 100,
  minStart: 6,        // charge needed before a boost can fire (no dribbling)
  burn: 34,           // charge per second while boosting (~2.9 s from full)
  gain: 36,           // charge per second at drift quality 1.0 (~2.8 s of clean drift)
  minSlip: 0.16,      // below this the car is not drifting
  maxSlip: 0.60,      // above this it is sliding out of control
  spinSlip: 0.78,     // above this the chain breaks outright
  minSpeed: 14,       // m/s; slow slides earn nothing
  perfectExit: 0.26,  // slip must fall below this on drift exit for a "perfect"
  comboWindow: 1.6,   // seconds to chain another drift
  thrust: 20,         // m/s^2 while boosting
  overspeed: 1.14,    // boost can push toward 114% of CAR.topSpeed
};

function surfaceDriftBonus(surface) {
  if (!surface) return 1;
  const kind = surface.kind || 'asphalt';
  if (kind === 'sand') return 0.55;      // sand slides but scrubs speed
  if (kind === 'verge') return 0.4;
  const grip = typeof surface.grip === 'number' ? surface.grip : 1;
  return clamp(1 + (1 - grip) * 0.9, 0.8, 1.35);   // wet asphalt = more charge
}

export function makeBoost() {
  return {
    charge: 0,
    active: false,
    burnTime: 0,          // seconds spent boosting this race
    driftScore: 0,        // integer-facing score, HUD reads this
    score: 0,             // float accumulator
    drifting: false,
    driftTime: 0,         // length of the drift in progress
    driftQuality: 0,
    chain: 0,
    chainTimer: 0,
    perfectDrifts: 0,
    bestDrift: 0,         // longest single drift in seconds (mastery reads it)
    bestChain: 0,
    events: [],           // drained by main.js: { type: 'perfect'|'empty', points }
    _wasDrifting: false,
    _driftPeak: 0,
    _driftScoreStart: 0,
  };
}

export function resetBoost(b) {
  b.charge = 0; b.active = false; b.burnTime = 0;
  b.driftScore = 0; b.score = 0; b.drifting = false;
  b.driftTime = 0; b.driftQuality = 0; b.chain = 0; b.chainTimer = 0;
  b.perfectDrifts = 0; b.bestDrift = 0; b.bestChain = 0;
  b.events.length = 0;
  b._wasDrifting = false; b._driftPeak = 0; b._driftScoreStart = 0;
  return b;
}

/** Drain queued feedback events (main.js turns these into HUD toasts). */
export function takeBoostEvents(b) {
  if (!b.events.length) return null;
  const out = b.events.slice();
  b.events.length = 0;
  return out;
}

/**
 * One fixed step of drift scoring + boost burning.
 * ctx = { handbrake: bool, boosting: bool, surface: { kind, grip } }
 */
export function updateBoost(b, car, ctx, dt) {
  const speed = Math.hypot(car.vx, car.vy);
  const slip = car.slip || 0;
  const surfMul = surfaceDriftBonus(ctx.surface);
  const overslide = clamp((slip - BOOST.maxSlip) / 0.2, 0, 1);
  const spinning = slip > BOOST.spinSlip;
  const drifting = slip > BOOST.minSlip && speed > BOOST.minSpeed && !spinning;

  b.drifting = drifting;

  if (drifting) {
    const sN = clamp((slip - BOOST.minSlip) / (0.5 - BOOST.minSlip), 0, 1);
    const speedN = clamp(speed / 48, 0, 1);
    const quality = sN * (0.55 + 0.45 * speedN) * surfMul * (1 - overslide * 0.85);
    // A handbrake-initiated drift is a deliberate drift; give it a small authority bonus.
    const hb = ctx.handbrake ? 1.06 : 1;
    b.driftQuality = quality * hb;
    b.driftTime += dt;
    b._driftPeak = Math.max(b._driftPeak, b.driftQuality);

    b.charge = clamp(b.charge + BOOST.gain * b.driftQuality * dt, 0, BOOST.max);
    b.score += b.driftQuality * (0.6 + speed / 30) * 40 * dt;
    b.chainTimer = 0;
  } else if (b._wasDrifting) {
    // ---- drift exit: score it, and pay a perfect-exit bonus if it was controlled ----
    const held = b.driftTime;
    const cleanExit = slip < BOOST.perfectExit && !spinning && speed > 12;
    const long = held > 0.35;
    if (long && cleanExit) {
      b.chain += 1;
      b.chainTimer = BOOST.comboWindow;
      b.bestChain = Math.max(b.bestChain, b.chain);
      b.perfectDrifts += 1;
      const bonus = Math.round(45 * Math.min(3, b.chain) * (0.6 + b._driftPeak));
      b.score += bonus;
      b.charge = clamp(b.charge + 5 + 2.5 * Math.min(3, b.chain), 0, BOOST.max);
      b.events.push({ type: 'perfect', points: bonus, chain: b.chain });
    } else if (held > 0.35 && spinning) {
      // slid out of control: the chain breaks and part of the drift score is lost
      b.score *= 0.75;
      b.chain = 0;
      b.events.push({ type: 'spin' });
    } else if (long) {
      // sloppy exit: no bonus, chain decays but is not destroyed
      b.chainTimer = Math.min(b.chainTimer, 0.6);
    }
    b.bestDrift = Math.max(b.bestDrift, held);
    b.driftTime = 0;
    b.driftQuality = 0;
    b._driftPeak = 0;
    b.charge = clamp(b.charge, 0, BOOST.max);
  }

  if (!drifting && b.chainTimer > 0) {
    b.chainTimer -= dt;
    if (b.chainTimer <= 0) b.chain = 0;
  }

  // ---- boost: burns charge, cannot engage on fumes ----
  const wants = !!ctx.boosting;
  if (!b.active && wants && b.charge >= BOOST.minStart) b.active = true;
  if (b.active) {
    if (!wants) {
      b.active = false;
    } else {
      b.charge -= BOOST.burn * dt;
      b.burnTime += dt;
      if (b.charge <= 0) {
        b.charge = 0;
        b.active = false;
        b.events.push({ type: 'empty' });
      }
    }
  }
  if (!b.active) b.charge = clamp(b.charge, 0, BOOST.max);

  b._wasDrifting = drifting;
  b.driftScore = Math.floor(b.score);
  return b;
}

/** Forward thrust for the active boost. Call AFTER stepVehicle so it stacks on the drive force. */
export function applyBoostImpulse(car, b, dt) {
  if (!b.active) return 0;
  const c = Math.cos(car.angle);
  const s = Math.sin(car.angle);
  const fwd = car.vx * c + car.vy * s;
  const specTop = car.spec ? car.spec.topSpeed : CAR.topSpeed;
  const cap = specTop * BOOST.overspeed;
  const fade = clamp(1 - (fwd - specTop) / (cap - specTop), 0, 1);
  const a = BOOST.thrust * fade;
  car.vx += c * a * dt;
  car.vy += s * a * dt;
  return a;
}

/** HUD-facing view. Percent fields match the existing hud.js contract (0..100). */
export function boostHud(b) {
  return {
    charge: b.charge,
    boostPct: b.charge,
    active: b.active,
    driftPct: clamp(((b.score % 300) / 300) * 100, 0, 100),
    driftScore: b.driftScore,
    quality: b.driftQuality,
    chain: b.chain,
    perfect: b.perfectDrifts,
  };
}
