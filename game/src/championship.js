// GATE 5 — RIVAL PERSONALITIES + CHAMPIONSHIP PROGRESSION (data + points, no UI).
//
// Two things live here:
//
// 1. RIVAL_PROFILES — per-rival driving modifiers layered on top of the shared ai.js brain.
//    ai.js is NOT edited. Its rivals already carry aggression / brakeLook / wander / wetCaution /
//    skill / lane; profileFor() remaps those numbers for a personality, and applyPersonality()
//    writes them onto the car. matchProfiles() additionally forces the field onto the five named
//    personalities even if ai.js RIVALS changed shape.
//
//      ACE MERIDIAN   aggressive: late brakes, small gap, maximum attack
//      LUNA REEF      precise: metronomic line, smooth steer, patient
//      KADE SUTRO     risk taker: wide wander, hunts the sand/shortcut line
//      MIRA HALO      corner specialist: tidy apexes, wet-weather caution
//      ROOK VALE      defensive: narrow lane, covers the inside
//
// 2. CHAMPIONSHIP — three acts, points table, act tuning (tide rate, rival strength, laps),
//    standings and progression. Pure data + arithmetic; the coordinator renders it.
//
// INTEGRATION (see GATE5-DONE.md):
//   const champ = makeChampionship();
//   const act   = currentAct(champ);                 // { name, laps, tideRate, rivalStrength }
//   rivals.forEach((r) => applyPersonality(r, actRivalStrength(champ)));
//   ... later, per simulated step:
//   stepVehicle(r, personaInput(r, track, dt, tideInfo(tide)), surf, dt);   // same signature as rivalInput
//   after results: recordRaceResult(champ, { position, field, bestLap, driftScore, masteryRating });
//   standings(champ) / championshipProgress(champ) -> summary screen.

import { clamp } from './config.js';
import { rivalInput, speedOf } from './ai.js';

export const RIVAL_PROFILES = {
  ace: {
    id: 'ace', name: 'ACE MERIDIAN', tag: 'AGGRESSIVE', color: '#2b6fd6',
    skill: 1.03, aggression: 0.95, brakeLook: 15, wander: 2.4, wetCaution: 0.85, lane: -5.2,
    shortcut: 0.45, blurb: 'Brakes later than anyone and lives on the leader\'s bumper.',
  },
  luna: {
    id: 'luna', name: 'LUNA REEF', tag: 'PRECISE', color: '#e0a12c',
    skill: 1.0, aggression: 0.5, brakeLook: 27, wander: 0.9, wetCaution: 0.65, lane: 5.0,
    shortcut: 0.3, blurb: 'Metronomic. Threads the same apex on lap one and lap ninety.',
  },
  kade: {
    id: 'kade', name: 'KADE SUTRO', tag: 'RISK TAKER', color: '#7a4fd0',
    skill: 0.98, aggression: 1.0, brakeLook: 14, wander: 3.4, wetCaution: 1.05, lane: -1.4,
    shortcut: 0.95, blurb: 'Gambles on the sand line every lap the tide lets him.',
  },
  mira: {
    id: 'mira', name: 'MIRA HALO', tag: 'CORNER SPECIALIST', color: '#1fa98a',
    skill: 1.01, aggression: 0.6, brakeLook: 25, wander: 0.7, wetCaution: 0.55, lane: 2.4,
    shortcut: 0.5, blurb: 'Carries speed through the esses where the field loses it.',
  },
  rook: {
    id: 'rook', name: 'ROOK VALE', tag: 'DEFENSIVE', color: '#d0453b',
    skill: 0.94, aggression: 0.45, brakeLook: 30, wander: 1.2, wetCaution: 1.1, lane: 0.6,
    shortcut: 0.25, blurb: 'Parks it on the inside and makes every pass an earned one.',
  },
};

const PROFILE_FALLBACK = {
  id: 'rival', name: 'RIVAL', tag: 'STEADY', color: '#94a3b8',
  skill: 0.95, aggression: 0.6, brakeLook: 24, wander: 1.6, wetCaution: 0.9, lane: 0,
  shortcut: 0.4, blurb: 'Consistent midfield runner.',
};

const PROFILE_ORDER = ['ace', 'luna', 'kade', 'mira', 'rook'];

export function profileFor(id) {
  return RIVAL_PROFILES[id] || PROFILE_FALLBACK;
}

/** Profile list in field order, for lineup screens. */
export function profileList() {
  return PROFILE_ORDER.map((id) => RIVAL_PROFILES[id]);
}

/**
 * Nudge a rival's shared-brain parameters to its personality. Mutates and returns the car.
 * `strength` 1.0 = nominal; the championship raises it per act.
 */
export function applyPersonality(car, strength = 1) {
  const p = profileFor(car.id);
  const s = clamp(strength, 0.85, 1.25);
  car.ai = car.ai || {};

  car.persona = p.tag;
  car.personaBlurb = p.blurb;
  car.baseSkill = typeof car.ai.skill === 'number' ? car.ai.skill : 0.95;
  car.baseAggression = typeof car.ai.aggression === 'number' ? car.ai.aggression : 0.6;

  // skill is the ai.js target-speed multiplier; strength is the act difficulty
  car.ai.skill = clamp(p.skill * s, 0.7, 1.25);
  car.ai.aggression = clamp(p.aggression * (0.94 + 0.06 * s), 0.2, 1.05);
  car.ai.brakeLook = p.brakeLook;          // short = late braking, long = conservative
  car.ai.wander = p.wander;                // lane appetite; wide = risk taker
  car.ai.wetCaution = p.wetCaution;        // how far the AI moves off-line in the wet
  car.ai.shortcutAppetite = p.shortcut;    // read by gate-4 shortcut logic / personaInput
  car.ai.strength = s;
  car.speedMul = 1 + (p.skill - 1) * 0.6;  // mild physical top-end difference
  return car;
}

/** Force the live rival field onto the five named personalities (ids may differ). */
export function matchProfiles(rivals, strength = 1) {
  rivals.forEach((car, i) => {
    const id = PROFILE_ORDER[i % PROFILE_ORDER.length];
    car.id = car.id || id;
    const p = RIVAL_PROFILES[id];
    // keep the identity used by the profile but keep the car's art if it already has one
    car.profileId = id;
    car.personaName = p.name;
    car.profile = p;
    const s = clamp(strength, 0.85, 1.25);
    car.ai = car.ai || {};
    car.ai.skill = clamp(p.skill * s, 0.7, 1.25);
    car.ai.aggression = p.aggression;
    car.ai.brakeLook = p.brakeLook;
    car.ai.wander = p.wander;
    car.ai.wetCaution = p.wetCaution;
    car.ai.shortcutAppetite = p.shortcut;
    car.ai.strength = s;
    car.persona = p.tag;
    car.personaBlurb = p.blurb;
  });
  return rivals;
}

/**
 * Drop-in replacement for ai.rivalInput() with the same signature shape.
 * Layers small personality modulations on top of the shared brain without editing ai.js.
 */
export function personaInput(car, track, dt, tide) {
  const base = rivalInput(car, track, dt, tide);
  const p = profileFor(car.profileId || car.id);

  let throttle = base.throttle;
  let steer = base.steer;

  // aggressive drivers commit harder to the throttle; precise ones smooth the wheel
  if (throttle > 0) throttle = Math.min(1, throttle * (0.95 + 0.1 * (p.aggression - 0.5)));
  if (p.brakeLook >= 26) steer *= 0.95;   // conservative: smoother inputs
  if (p.brakeLook <= 15) steer *= 1.05;   // late braker: sharper corrections

  return { throttle, steer, handbrake: base.handbrake };
}

// ---------------------------------------------------------------------------------------------
// Championship

export const POINTS = [25, 18, 15, 12, 10, 8];    // 1st..6th

export const ACTS = [
  {
    id: 'coastal-open', name: 'ACT 1 · COASTAL OPEN', index: 0,
    laps: 3, tideRate: 1.0, rivalStrength: 0.96, pointsMult: 1,
    brief: 'Learn the line. Rivals hold station; the tide is gentle.',
    medalGoal: 'PERFECT LINE',
  },
  {
    id: 'rising-challenge', name: 'ACT 2 · RISING CHALLENGE', index: 1,
    laps: 3, tideRate: 1.35, rivalStrength: 1.02, pointsMult: 1,
    brief: 'Tide turns faster. Rivals attack; shortcuts get risky.',
    medalGoal: 'TIDE RIDER',
  },
  {
    id: 'high-tide-finals', name: 'ACT 3 · HIGH TIDE FINALS', index: 2,
    laps: 4, tideRate: 1.7, rivalStrength: 1.09, pointsMult: 1,
    brief: 'Championship finale. Full-strength field, brutal tide swings.',
    medalGoal: 'COASTAL CHAMPION',
  },
];

export function makeChampionship() {
  return {
    actIndex: 0,
    acts: ACTS.map((a) => ({ ...a, done: false, myFinish: 0, myPoints: 0 })),
    table: {},            // rival name -> cumulative points
    playerPoints: 0,
    raceCount: 0,
    finished: false,
    history: [],
  };
}

export function resetChampionship(c) {
  Object.assign(c, makeChampionship());
  return c;
}

export function currentAct(c) {
  return c.acts[Math.min(c.actIndex, c.acts.length - 1)];
}

/** Tide-phase duration scale for this act (main.js multiplies tide.duration by it). */
export function actTideScale(c) {
  return currentAct(c).tideRate;
}

/** Rival strength multiplier the coordinator passes to applyPersonality(). */
export function actRivalStrength(c) {
  return currentAct(c).rivalStrength;
}

export function actLaps(c) {
  return currentAct(c).laps;
}

/**
 * Fold one race into the championship.
 * r = { position, field: [{ name, position }], bestLap, driftScore, masteryRating, usedShortcut }
 * Returns { points, actDone, championshipDone, standings }.
 */
export function recordRaceResult(c, r) {
  const act = currentAct(c);
  const pos = clamp(Math.round(r.position || 6), 1, 6);
  const points = (POINTS[pos - 1] || 0) * (act.pointsMult || 1);

  c.playerPoints += points;
  if (r.playerName) c.playerName = r.playerName;
  act.myPoints += points;
  act.myFinish = pos;
  act.done = true;
  c.raceCount += 1;

  // Rivals score from the finishing order the coordinator passes in.
  if (Array.isArray(r.field)) {
    for (const f of r.field) {
      if (!f || !f.name) continue;
      const p = clamp(Math.round(f.position || 6), 1, 6);
      c.table[f.name] = (c.table[f.name] || 0) + (POINTS[p - 1] || 0);
    }
  }

  c.history.push({
    act: act.id, position: pos, points,
    bestLap: r.bestLap || 0, driftScore: r.driftScore || 0,
    masteryRating: r.masteryRating || 0, usedShortcut: !!r.usedShortcut,
  });

  if (c.actIndex < c.acts.length - 1) c.actIndex += 1;
  else c.finished = true;

  return {
    points,
    actDone: true,
    championshipDone: c.finished,
    standings: standings(c),
  };
}

/** Player + rivals sorted by points, with position numbers. */
export function standings(c) {
  const rows = [
    { name: c.playerName || 'VEGA RYDER', points: c.playerPoints, you: true },
    ...Object.entries(c.table).map(([name, points]) => ({ name, points, you: false })),
  ];
  rows.sort((a, b) => b.points - a.points);
  return rows.map((row, i) => ({ ...row, position: i + 1 }));
}

export function playerStanding(c) {
  return standings(c).find((r) => r.you);
}

export function actsWon(c) {
  return c.acts.filter((a) => a.myFinish === 1).length;
}

export function championshipProgress(c) {
  const st = playerStanding(c);
  return {
    actIndex: c.actIndex,
    actName: currentAct(c).name,
    races: c.raceCount,
    points: c.playerPoints,
    standing: st ? st.position : 0,
    finished: c.finished,
    actsWon: actsWon(c),
    progress: c.raceCount / c.acts.length,
  };
}
