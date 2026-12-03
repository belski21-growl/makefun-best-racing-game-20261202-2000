// GATE 5 — SKILL MEDALS + TRACK MASTERY.
//
// Medals are earned from real driving numbers, never awarded on entry. Mastery keeps the
// session's bests so repeated races show progress (best lap, best race, wins, drift bests...).
//
// INTEGRATION (see GATE5-DONE.md):
//   const mastery = makeMastery();
//   laps:    on player lap event -> recordLap(mastery, { time, clean, collisions })
//   per step: recordRaceTick(mastery, { drift: boostSys.bestDrift, charge: boostSys.charge,
//                                        nearMisses: draftSys.nearMisses, drafting: draftSys.active })
//   finish:  const res = finishRace(mastery, {
//              position, totalTime, bestLap, driftScore, nearMisses, cleanLaps,
//              perfectDrifts, draftOvertakes, tidePhase, usedShortcut, laps });
//            res.newMedals -> result screen; mastery stays for the next race.

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export const MEDALS = [
  {
    id: 'perfect-line', name: 'PERFECT LINE',
    desc: 'Finish with 3+ perfect drift exits in one race.',
    test: (r) => r.perfectDrifts >= 3,
  },
  {
    id: 'drift-master', name: 'DRIFT MASTER',
    desc: 'Score 4,000 drift points in one race.',
    test: (r) => r.driftScore >= 4000,
  },
  {
    id: 'clean-racer', name: 'CLEAN RACER',
    desc: 'Complete every lap of a race without a collision.',
    test: (r) => r.laps > 0 && r.cleanLaps >= r.laps,
  },
  {
    id: 'slipstream-king', name: 'SLIPSTREAM KING',
    desc: 'Land 2 draft overtakes in one race.',
    test: (r) => r.draftOvertakes >= 2,
  },
  {
    id: 'near-miss-artist', name: 'NEAR MISS ARTIST',
    desc: '4 near misses in one race.',
    test: (r) => r.nearMisses >= 4,
  },
  {
    id: 'tide-rider', name: 'TIDE RIDER',
    desc: 'Win a race that finished on high tide.',
    test: (r) => r.position === 1 && r.tidePhase === 'high',
  },
  {
    id: 'shortcut-specialist', name: 'SHORTCUT SPECIALIST',
    desc: 'Win while using the beach shortcut.',
    test: (r) => r.position === 1 && r.usedShortcut,
  },
  {
    id: 'photo-finish', name: 'PHOTO FINISH',
    desc: 'Finish within 1.5 s of the winner.',
    test: (r) => r.position > 1 && r.gapToWinner > 0 && r.gapToWinner <= 1.5,
  },
  {
    id: 'coastal-champion', name: 'COASTAL CHAMPION',
    desc: 'Win all three championship acts.',
    test: (r) => r.actsWon >= 3,
  },
  {
    id: 'sub-60-lap', name: 'LINE LOCKED',
    desc: 'Set a lap under 60 s.',
    test: (r) => r.bestLap > 0 && r.bestLap < 60,
  },
];

export const MASTERY_TARGETS = {
  bestLap: 62,       // seconds: beat this and the track is "learned"
  bestRace: 190,
  wins: 3,
  driftBest: 5000,
  cleanLaps: 6,
  nearMisses: 20,
  draftOvertakes: 4,
};

export function makeMastery() {
  return {
    races: 0,
    wins: 0,
    podiums: 0,
    bestLap: 0,
    bestRace: 0,
    totalLaps: 0,
    cleanLaps: 0,
    collisions: 0,
    bestDrift: 0,
    bestDriftScore: 0,
    nearMisses: 0,
    draftOvertakes: 0,
    perfectDrifts: 0,
    medals: {},          // id -> epoch ms earned
    lastResult: null,
    history: [],         // one entry per race, capped
    _raceDirty: false,   // a collision happened since the last lap was booked
  };
}

export function resetMastery(m) {
  const fresh = makeMastery();
  Object.assign(m, fresh);
  return m;
}

/** Called by main.js on a collision involving the player (wall, prop or car). */
export function recordCollision(m) {
  m.collisions += 1;
  m._raceDirty = true;
  return m;
}

/** Called on the player's lap event. clean is derived from the collision flag. */
export function recordLap(m, lap) {
  const clean = lap.clean !== undefined ? !!lap.clean : !m._raceDirty;
  m.totalLaps += 1;
  if (clean) m.cleanLaps += 1;
  if (lap.time > 0 && (!m.bestLap || lap.time < m.bestLap)) m.bestLap = lap.time;
  m._raceDirty = false;
  return { clean };
}

/** Cheap per-step sampling of running bests (drift chain peaks mid-race). */
export function recordRaceTick(m, s) {
  if (s.drift > m.bestDrift) m.bestDrift = s.drift;
  if (s.driftScore > m.bestDriftScore) m.bestDriftScore = s.driftScore;
  return m;
}

/**
 * Close out a race: fold the result into mastery, award any newly earned medals.
 * r = { position, totalTime, bestLap, driftScore, nearMisses, cleanLaps, laps,
 *       perfectDrifts, draftOvertakes, tidePhase, usedShortcut, gapToWinner, actsWon }
 */
export function finishRace(m, r) {
  const row = {
    position: r.position || 6,
    totalTime: r.totalTime || 0,
    bestLap: r.bestLap || 0,
    driftScore: r.driftScore || 0,
    nearMisses: r.nearMisses || 0,
    cleanLaps: r.cleanLaps || 0,
    laps: r.laps || 0,
    perfectDrifts: r.perfectDrifts || 0,
    draftOvertakes: r.draftOvertakes || 0,
    tidePhase: r.tidePhase || 'low',
    usedShortcut: !!r.usedShortcut,
    gapToWinner: r.gapToWinner || 0,
    actsWon: r.actsWon || 0,
  };

  m.races += 1;
  if (row.position === 1) m.wins += 1;
  if (row.position <= 3) m.podiums += 1;
  if (row.bestLap > 0 && (!m.bestLap || row.bestLap < m.bestLap)) m.bestLap = row.bestLap;
  if (row.totalTime > 0 && (!m.bestRace || row.totalTime < m.bestRace)) m.bestRace = row.totalTime;
  m.nearMisses += row.nearMisses;
  m.draftOvertakes += row.draftOvertakes;
  m.perfectDrifts += row.perfectDrifts;

  const newMedals = [];
  for (const medal of MEDALS) {
    if (m.medals[medal.id]) continue;
    let earned = false;
    try { earned = !!medal.test(row); } catch { earned = false; }
    if (earned) {
      m.medals[medal.id] = Date.now();
      newMedals.push(medal);
    }
  }

  m.lastResult = row;
  m.history.push({ ...row, at: Date.now() });
  if (m.history.length > 40) m.history.shift();

  return { row, newMedals, masteryRating: masteryRating(m) };
}

/** 0..100 track-mastery rating from the targets, for the results/championship screens. */
export function masteryRating(m) {
  const t = MASTERY_TARGETS;
  const frac = (v, target) => (target <= 0 ? 0 : Math.min(1, v / target));
  const lapPace = m.bestLap > 0 ? clamp01((t.bestLap + 8 - m.bestLap) / 16) : 0;
  const parts = [
    lapPace * 0.25,
    frac(m.wins, t.wins) * 0.2,
    frac(m.bestDriftScore, t.driftBest) * 0.2,
    frac(m.cleanLaps, t.cleanLaps) * 0.15,
    frac(m.nearMisses, t.nearMisses) * 0.1,
    frac(m.draftOvertakes, t.draftOvertakes) * 0.1,
  ];
  const sum = parts.reduce((a, b) => a + b, 0);
  return Math.round(clamp01(sum) * 100);
}

export function medalList(m) {
  return MEDALS.map((medal) => ({
    id: medal.id, name: medal.name, desc: medal.desc, earned: !!m.medals[medal.id],
  }));
}

export function masterySnapshot(m) {
  return {
    races: m.races,
    wins: m.wins,
    podiumRate: m.races ? m.podiums / m.races : 0,
    bestLap: m.bestLap,
    bestRace: m.bestRace,
    cleanLaps: m.cleanLaps,
    totalLaps: m.totalLaps,
    bestDriftScore: m.bestDriftScore,
    nearMisses: m.nearMisses,
    draftOvertakes: m.draftOvertakes,
    medals: Object.keys(m.medals).length,
    rating: masteryRating(m),
  };
}

/**
 * One-call race close-out: folds the race into mastery (medals, bests) and into the
 * championship (points, acts) so the coordinator cannot wire the two out of order.
 *
 * settleRace({ mastery, championship, position, totalTime, bestLap, driftScore,
 *              nearMisses, cleanLaps, laps, perfectDrifts, draftOvertakes,
 *              tidePhase, usedShortcut, gapToWinner, field })
 *   field = [{ name, position }] for every car (player included)
 * -> { newMedals, masteryRating, points, actDone, championshipDone, standings, snapshot }
 */
export function settleRace(o) {
  const mastery = o.mastery;
  const championship = o.championship;

  // Championship points need actsWon, which needs the acts the player already won; read it
  // lazily from the championship module only when present.
  const actsWon = championship
    ? championship.acts.filter((a) => a.myFinish === 1).length
    : (o.actsWon || 0);

  const res = finishRace(mastery, {
    position: o.position,
    totalTime: o.totalTime,
    bestLap: o.bestLap,
    driftScore: o.driftScore,
    nearMisses: o.nearMisses,
    cleanLaps: o.cleanLaps,
    laps: o.laps,
    perfectDrifts: o.perfectDrifts,
    draftOvertakes: o.draftOvertakes,
    tidePhase: o.tidePhase,
    usedShortcut: o.usedShortcut,
    gapToWinner: o.gapToWinner,
    actsWon,
  });

  let champ = null;
  if (championship) {
    champ = recordRaceResult(championship, {
      position: o.position,
      field: o.field,
      bestLap: o.bestLap,
      driftScore: o.driftScore,
      masteryRating: res.masteryRating,
      usedShortcut: o.usedShortcut,
    });
  }

  return {
    newMedals: res.newMedals,
    masteryRating: res.masteryRating,
    points: champ ? champ.points : 0,
    actDone: champ ? champ.actDone : false,
    championshipDone: champ ? champ.championshipDone : false,
    standings: champ ? champ.standings : [],
    snapshot: masterySnapshot(mastery),
  };
}
