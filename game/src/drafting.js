// GATE 5 — DRAFTING (real slipstream) + NEAR-MISS REWARDS.
//
// Replaces main.js `drafting: false` in the HUD snapshot. Detects a rival genuinely ahead in
// the same lane within a slipstream cone, hands out a speed benefit that ramps in, and pays
// near-miss bonuses when the player passes close by at speed.
//
// INTEGRATION (see GATE5-DONE.md):
//   const draftSys = makeDrafting();
//   simStep: after the rivals have moved
//     updateDrafting(draftSys, player, rivals, track, boostSys, dt);
//     applyDraftImpulse(player, draftSys, dt);
//   hudSnapshot: drafting: draftSys.active, draftGap: draftSys.gap
//   resetRace(): resetDrafting(draftSys)

import { CAR, clamp } from './config.js';

export const DRAFT = {
  maxGap: 16,          // metres of track distance behind a rival
  minGap: 1.5,
  maxLateral: 2.6,     // metres off the rival's line; outside this there is no clean air
  minSpeed: 15,        // m/s
  rampIn: 1.2,         // seconds to reach full strength
  thrust: 11,          // m/s^2 at full strength (noticeable, below boost)
  overspeed: 1.03,     // gently exceeds own top speed while in the tow
  nearMissDist: 3.4,   // metres of car-to-car separation counting as a near miss
  nearMissSide: 1.25,  // minimum lateral separation: a pass, not a rear-end bump
  nearMissClosing: 5,  // m/s of relative speed required
  nearMissCooldown: 3.5,
  nearMissCharge: 9,   // charge handed to boost.js on a near miss
  nearMissPoints: 60,
};

export function makeDrafting() {
  return {
    active: false,
    streak: 0,        // seconds continuously in the tow
    strength: 0,      // 0..1 ramp
    target: null,     // car id being followed
    gap: 0,
    lateral: 0,
    nearMisses: 0,
    draftOvertakes: 0,
    draftTime: 0,
    events: [],
    _cool: {},        // id -> seconds until this rival can pay a near miss again
    _wasDrafting: false,
    _bestStrength: 0,
    _aheadIds: {},    // ids that were ahead last step, for the draft-overtake check
    _passWindow: 0,   // seconds left to complete a pass begun from a strong tow
    _passTarget: null,
  };
}

export function resetDrafting(d) {
  d.active = false; d.strength = 0; d.streak = 0; d.target = null;
  d.gap = 0; d.lateral = 0; d.nearMisses = 0; d.draftOvertakes = 0; d.draftTime = 0;
  d.events.length = 0;
  d._cool = {}; d._wasDrafting = false; d._bestStrength = 0; d._aheadIds = {};
  return d;
}

export function takeDraftEvents(d) {
  if (!d.events.length) return null;
  const out = d.events.slice();
  d.events.length = 0;
  return out;
}

/**
 * One fixed step. `track` is the sampled centreline; each car carries progress.dist (filled by
 * lap-manager) so the gap is a track distance, not a straight-line guess.
 */
export function updateDrafting(d, player, rivals, track, boostSys, dt) {
  const L = track.length;
  const speed = Math.hypot(player.vx, player.vy);
  const pDist = player.progress ? player.progress.dist : 0;

  let best = null;
  let bestGap = Infinity;

  for (const r of rivals) {
    if (!r.progress) continue;
    const lapDelta = r.progress.lap - player.progress.lap;
    let gap = (r.progress.dist - pDist) + lapDelta * L;
    // wrap for the same lap: a rival just over the line is still physically in front of us
    if (lapDelta === 0 && gap < -L * 0.5) gap += L;
    if (gap <= DRAFT.minGap || gap >= DRAFT.maxGap) continue;
    if (gap < bestGap) { bestGap = gap; best = r; }
  }

  let inDraft = false;
  if (best && speed > DRAFT.minSpeed) {
    const lateral = Math.abs(lateralGap(player, best, track));
    if (lateral <= DRAFT.maxLateral) {
      inDraft = true;
      d.target = best.id;
      d.gap = bestGap;
      d.lateral = lateral;
    }
  }

  if (inDraft) {
    // closer + more centred = stronger tow
    const gapN = clamp(1 - (d.gap - DRAFT.minGap) / (DRAFT.maxGap - DRAFT.minGap), 0, 1);
    const latN = clamp(1 - d.lateral / DRAFT.maxLateral, 0, 1);
    const want = clamp(gapN * (0.55 + 0.45 * latN) * clamp(speed / 40, 0, 1.2), 0, 1);
    d.strength += (want - d.strength) * Math.min(1, dt / DRAFT.rampIn);
    d.streak += dt;
    d.draftTime += dt;
    d._bestStrength = Math.max(d._bestStrength, d.strength);
    if (!d._wasDrafting) d.events.push({ type: 'draft-on' });
    d._aheadIds[d.target] = true;
    // a strong tow arms a pass window: if we get past this car soon, it was a draft pass
    if (d.strength > 0.35) {
      d._passWindow = 4.5;
      d._passTarget = d.target;
    }
  } else {
    if (d._wasDrafting && d._bestStrength > 0.35) {
      d._passWindow = 4.5;
      if (d.target) d._passTarget = d.target;
    }
    d.strength += (0 - d.strength) * Math.min(1, dt * 3);
    d.streak = 0;
    d.target = null;
    d.gap = 0;
    d.lateral = 0;
    d._bestStrength = 0;
  }
  d.active = inDraft && d.strength > 0.12;
  d._wasDrafting = inDraft;

  // ---- did the armed pass complete? rival now clearly behind us ----
  if (d._passWindow > 0) {
    d._passWindow -= dt;
    const tgt = rivals.find((c) => c.id === d._passTarget);
    if (tgt && tgt.progress) {
      let gap = (tgt.progress.dist - player.progress.dist) + (tgt.progress.lap - player.progress.lap) * L;
      if (gap < -L * 0.5) gap += L;
      if (gap < -6) {
        d.draftOvertakes += 1;
        d.events.push({ type: 'draft-overtake', rival: tgt.name });
        d._passWindow = 0;
        d._passTarget = null;
      }
    } else if (d._passWindow <= 0) {
      d._passTarget = null;
    }
  }

  // ---- near misses: anyone we brush past closely at speed ----
  for (const r of rivals) {
    d._cool[r.id] = Math.max(0, (d._cool[r.id] || 0) - dt);
    if (d._cool[r.id] > 0) continue;
    const dx = r.x - player.x;
    const dy = r.y - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist > DRAFT.nearMissDist) continue;
    const closing = Math.abs(relativeSpeed(player, r));
    if (closing < DRAFT.nearMissClosing) continue;
    // must be a pass, not a bump: different lateral lanes, roughly alongside
    const idx = nearestIdx(track, player.x, player.y);
    const side = Math.abs((player.x - r.x) * track.points[idx].nx + (player.y - r.y) * track.points[idx].ny);
    if (side < DRAFT.nearMissSide) continue;
    d.nearMisses += 1;
    d._cool[r.id] = DRAFT.nearMissCooldown;
    if (boostSys) {
      boostSys.charge = clamp(boostSys.charge + DRAFT.nearMissCharge, 0, 100);
      boostSys.score += DRAFT.nearMissPoints;
    }
    d.events.push({ type: 'near-miss', rival: r.name, points: DRAFT.nearMissPoints });
  }

  return d;
}

/** Draft thrust. Call after stepVehicle + boost impulse. */
export function applyDraftImpulse(car, d, dt) {
  if (!d.active || d.strength <= 0) return 0;
  const c = Math.cos(car.angle);
  const s = Math.sin(car.angle);
  const fwd = car.vx * c + car.vy * s;
  const cap = CAR.topSpeed * DRAFT.overspeed;
  const fade = clamp(1 - (fwd - CAR.topSpeed * 0.9) / (cap - CAR.topSpeed * 0.9), 0, 1);
  const a = DRAFT.thrust * d.strength * fade;
  car.vx += c * a * dt;
  car.vy += s * a * dt;
  return a;
}

/** Per-step draft thrust applied to a *rival*. Rivals get half the player's tow bonus. */
export function applyRivalDraft(car, d, dt) {
  return applyDraftImpulse(car, { active: d.active, strength: d.strength * 0.5 }, dt);
}

export function draftHud(d) {
  return {
    drafting: d.active,
    draftStrength: d.strength,
    draftGap: d.gap,
    draftOvertakes: d.draftOvertakes,
  };
}

// ---------- helpers ----------
function nearestIdx(track, x, y) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < track.count; i += 1) {
    const p = track.points[i];
    const dd = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (dd < bestD) { bestD = dd; best = i; }
  }
  return best;
}

function lateralGap(a, b, track) {
  const i = nearestIdx(track, b.x, b.y);
  const p = track.points[i];
  return (a.x - b.x) * p.nx + (a.y - b.y) * p.ny;
}

function relativeSpeed(a, b) {
  const ca = Math.cos(a.angle), sa = Math.sin(a.angle);
  const cb = Math.cos(b.angle), sb = Math.sin(b.angle);
  const fa = a.vx * ca + a.vy * sa;
  const fb = b.vx * cb + b.vy * sb;
  return fa - fb;
}
