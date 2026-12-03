// Lap bookkeeping: position along the lap, ordered checkpoints, lap times, finishing order and
// the standings table the results screen reads.
//
// Progress is measured as (lapsCompleted + lapFraction), so ordering the field is one sort on a
// single number and cannot desync from the lap counter.
//
// WRONG-WAY SAFETY: gates (including the start/finish line) are direction sensitive. A car that
// reverses across the line — or spins and re-crosses a gate — is ignored, because the gate only
// scores when it is crossed along the racing tangent AND it is the next gate in sequence.
//
// INTEGRATION (see GATE3-DONE.md): main.js's existing loop is enough:
//   makeRaceState(track, checkpoints, cars, 3); makeProgress(car, dist) at spawn;
//   per step, per car: updateProgress(race, car, dist, dt); then updateOrder(race);
//   HUD: positionOf(race, player), race.time, car.progress.lap.
//   results.js renders raceTable(race) when race.ended.

import { buildStartGate } from './checkpoint.js';

/** Clock is advanced once per simulation step, by the first car in the field. */
const CLOCK_CAR_INDEX = 0;

// --- module-level event bus so the results screen can subscribe without a per-frame call ---
let LAST_RACE = null;
const END_LISTENERS = [];
const RESET_LISTENERS = [];

/** The race object most recently created (main.js's race). */
export function lastRace() { return LAST_RACE; }
/** Subscribe to "the race just ended". Returns an unsubscribe function. */
export function onRaceEnd(fn) { END_LISTENERS.push(fn); return () => END_LISTENERS.splice(END_LISTENERS.indexOf(fn), 1); }
/** Subscribe to "the race was restarted / cleared". */
export function onRaceReset(fn) { RESET_LISTENERS.push(fn); return () => RESET_LISTENERS.splice(RESET_LISTENERS.indexOf(fn), 1); }

function emitEnd(race) { for (const fn of END_LISTENERS.slice()) { try { fn(race); } catch { /* a listener must not break the sim */ } } }
function emitReset(race) { for (const fn of RESET_LISTENERS.slice()) { try { fn(race); } catch { /* ditto */ } } }

export function makeRaceState(track, checkpoints, cars, laps) {
  const race = {
    track,
    checkpoints,
    startGate: buildStartGate(track),
    cars,
    laps,
    totalLaps: laps,
    started: false,
    time: 0,
    lapStart: 0,
    bestLap: 0,
    lastLap: 0,
    order: cars.map((c) => c.id),
    finished: [],        // car ids, in finish order
    finishTimes: {},     // id -> seconds
    ended: false,
    endReason: null,     // 'all-finished' | 'grace' | null
    graceLeft: 0,
  };
  LAST_RACE = race;
  return race;
}

/** Per-car race progress record, attached at spawn. */
export function makeProgress(car, dist) {
  car.progress = {
    dist,
    lap: 0,
    next: 0,
    prev: { x: car.x, y: car.y },
    prevDist: dist,
    frac: dist,
    lapStartTime: 0,
    lapTimes: [],
    bestLap: 0,
    lastLap: 0,
    finished: false,
    finishTime: 0,
    wrongWay: false,
    backDist: 0,
    lastGate: null,
  };
  return car.progress;
}

/** Clear every car's progress record and the race clock (used by restart). */
export function resetRaceState(race) {
  race.started = false;
  race.time = 0;
  race.lapStart = 0;
  race.bestLap = 0;
  race.lastLap = 0;
  race.finished = [];
  race.finishTimes = {};
  race.ended = false;
  race.endReason = null;
  race.graceLeft = 0;
  for (const car of race.cars) {
    const pr = car.progress;
    if (!pr) continue;
    pr.prev.x = car.x; pr.prev.y = car.y;
    pr.lap = 0;
    pr.next = 0;
    pr.lapStartTime = 0;
    pr.lapTimes = [];
    pr.bestLap = 0;
    pr.lastLap = 0;
    pr.finished = false;
    pr.finishTime = 0;
    pr.wrongWay = false;
    pr.backDist = 0;
    pr.lastGate = null;
    pr.prevDist = pr.dist;
  }
  race.order = race.cars.map((c) => c.id);
  emitReset(race);
  return race;
}

/**
 * Optional: drive the race clock from an external timer (main.js's `elapsed`), so the HUD and
 * the results always agree. Safe to call every frame; ignored once the race has ended.
 */
export function syncRaceTime(race, seconds) {
  if (!race || race.ended) return race;
  if (Number.isFinite(seconds) && seconds >= 0) race.time = seconds;
  return race;
}

/** Shortest signed distance along the loop from a to b (metres). */
function deltaDist(L, a, b) {
  let d = b - a;
  if (d > L / 2) d -= L;
  if (d < -L / 2) d += L;
  return d;
}

/**
 * Advance one car's lap state. Returns an event string or null:
 *   'lap' | 'cp' | 'finish' | 'wrongway' | 'race-end'
 * `dist` is the car's current distance along the centreline; `dt` advances the race clock.
 */
export function updateProgress(race, car, dist, dt) {
  const pr = car.progress;
  const L = race.track.length;

  if (!race.started && car === race.cars[CLOCK_CAR_INDEX] && !race.ended) race.started = true;

  // One clock: advanced by the first car only, so 6 cars do not sextuple the timer.
  if (car === race.cars[CLOCK_CAR_INDEX] && !race.ended) {
    race.time += dt;
    if (race.endReason === 'grace' || race.graceLeft > 0) {
      race.graceLeft -= dt;
      if (race.graceLeft <= 0 && !race.ended) {
        race.ended = true;
        race.endReason = 'grace';
        emitEnd(race);
      }
    }
  }

  pr.prev.x = car.px !== undefined ? car.px : pr.prev.x;
  pr.prev.y = car.py !== undefined ? car.py : pr.prev.y;
  pr.frac = dist;

  // --- wrong-way / backwards detection, in metres so it is frame-rate independent ---
  const delta = deltaDist(L, pr.dist, dist);
  if (delta < -0.02) pr.backDist = Math.min(60, pr.backDist + Math.abs(delta));
  else pr.backDist = Math.max(0, pr.backDist - Math.abs(delta) * 2.2);
  const wasWrong = pr.wrongWay;
  pr.wrongWay = pr.backDist > 14 && !pr.finished;
  pr.dist = dist;

  if (pr.finished) {
    pr.prevDist = dist;
    return pr.wrongWay && !wasWrong ? 'wrongway' : null;
  }

  let ev = null;

  // --- ordered checkpoints: only the next gate in sequence can score, forward only ---
  if (!pr.finished && pr.next < race.checkpoints.length) {
    const cp = race.checkpoints[pr.next];
    const info = crossInfoLocal(cp, pr.prev, car);
    if (info && info.forward) {
      pr.next += 1;
      pr.lastGate = cp.order;
      ev = 'cp';
    }
  }

  // --- start/finish line ---
  if (race.startGate) {
    const info = crossInfoLocal(race.startGate, pr.prev, car);
    if (info && !info.forward) {
      // Back across the line: every gate must be re-earned, so no free lap on the way back.
      pr.next = 0;
      pr.lastGate = null;
    } else if (info && info.forward && pr.next >= race.checkpoints.length) {
      pr.lap += 1;
      pr.next = 0;
      pr.lastLap = race.time - pr.lapStartTime;
      if (pr.lapTimes.length || race.time > 0) {
        pr.lapTimes.push(pr.lastLap);
        if (!pr.bestLap || pr.lastLap < pr.bestLap) pr.bestLap = pr.lastLap;
      }
      pr.lapStartTime = race.time;
      ev = 'lap';

      if (pr.lap >= race.totalLaps) {
        pr.lap = race.totalLaps;
        pr.finished = true;
        pr.finishTime = race.time;
        pr.wrongWay = false;
        if (!race.finished.includes(car.id)) race.finished.push(car.id);
        race.finishTimes[car.id] = pr.finishTime;
        ev = 'finish';
        if (!race.ended) {
          if (race.finished.length >= race.cars.length) {
            race.ended = true;
            race.endReason = 'all-finished';
            emitEnd(race);
          } else if (car === race.cars[CLOCK_CAR_INDEX]) {
            // Player is home: give the field a short grace window, then post the results.
            race.graceLeft = 40;
            race.endReason = 'grace';
          }
        }
      }
    }
  }

  pr.prevDist = dist;
  return ev;
}

/** Local copy of the gate-crossing test so lap-manager does not depend on call order. */
function crossInfoLocal(gate, prev, car) {
  const a = (prev.x - gate.x) * gate.tx + (prev.y - gate.y) * gate.ty;
  const b = (car.x - gate.x) * gate.tx + (car.y - gate.y) * gate.ty;
  if (!((a < 0 && b >= 0) || (a > 0 && b <= 0))) return null;
  const t = a === b ? 0 : a / (a - b);
  const px = prev.x + (car.x - prev.x) * t;
  const py = prev.y + (car.y - prev.y) * t;
  const lateral = (px - gate.x) * gate.nx + (py - gate.y) * gate.ny;
  const limit = gate.halfWidth || 10;
  if (Math.abs(lateral) > limit) return null;
  // Guard against a lap-length teleport across a gate (respawn) counting as a crossing.
  if (Math.hypot(car.x - prev.x, car.y - prev.y) > 45) return null;
  return { forward: b > a, lateral, x: px, y: py };
}

/** Full progress number used for standings. */
export function progressOf(race, car) {
  const pr = car.progress;
  if (!pr) return 0;
  return pr.lap + pr.frac / race.track.length;
}

/**
 * Sort cars into race.order: finishers first by finish time, then the rest by distance covered.
 * Returns the ordered array of cars.
 */
export function updateOrder(race) {
  const pos = new Map();
  race.finished.forEach((id, i) => pos.set(id, i));
  const arr = race.cars.slice().sort((a, b) => {
    const fa = pos.has(a.id), fb = pos.has(b.id);
    if (fa && fb) return pos.get(a.id) - pos.get(b.id);
    if (fa) return -1;
    if (fb) return 1;
    return progressOf(race, b) - progressOf(race, a);
  });
  race.order = arr.map((c) => c.id);
  return arr;
}

/** Race position (1-based) of a car. */
export function positionOf(race, car) {
  const p = race.order.indexOf(car.id);
  return p < 0 ? race.cars.length : p + 1;
}

/**
 * Standings table for the results screen. One row per car, in current order.
 * Rows carry everything a result screen needs; nothing is computed at draw time.
 */
export function raceTable(race) {
  const winner = race.finished.length ? race.finished[0] : null;
  const winnerTime = winner ? race.finishTimes[winner] : 0;
  // Rows in standings order: the table must read 1..6, never grid order.
  const ordered = updateOrder(race);

  return ordered.map((car) => {
    const pr = car.progress;
    const done = pr.finished;
    // Projected finish for cars still running: pace so far scaled to the full race distance.
    const prog = progressOf(race, car);
    const eta = done ? pr.finishTime
      : (prog > 0.05 ? (race.time / prog) * race.totalLaps : race.time + 999);
    return {
      id: car.id,
      name: car.name,
      number: car.number || (car.isPlayer ? '1' : ''),
      paint: car.paint,
      trim: car.trim,
      isPlayer: !!car.isPlayer,
      position: positionOf(race, car),
      laps: pr.lap,
      totalLaps: race.totalLaps,
      finished: done,
      status: done ? 'FINISHED' : 'RUNNING',
      time: done ? pr.finishTime : race.time,
      gap: done && winnerTime ? pr.finishTime - winnerTime : (done ? 0 : null),
      bestLap: pr.bestLap,
      lastLap: pr.lastLap,
      lapTimes: pr.lapTimes.slice(),
      eta,
    };
  });
}

/** Compact summary for the results header. */
export function raceSummary(race) {
  const rows = raceTable(race);
  const player = rows.find((r) => r.isPlayer) || rows[0];
  return {
    ended: race.ended,
    totalLaps: race.totalLaps,
    time: race.time,
    winner: race.finished[0] || null,
    winnerTime: race.finished[0] ? race.finishTimes[race.finished[0]] : 0,
    playerPosition: player ? player.position : rows.length,
    playerTime: player ? player.time : 0,
    playerBestLap: player ? player.bestLap : 0,
    field: rows.length,
    finishers: race.finished.length,
    rows,
  };
}
