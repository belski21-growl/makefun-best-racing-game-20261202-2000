// TIDELINE: RISING CIRCUIT - integrated entry point (Gates 1-5).
// Boots the world, runs the fixed-step sim, renders, feeds the HUD.
// Wired: drift (Gate 2), boost + drafting + medals + championship (Gate 5),
// tide + shortcut (Gate 4), race completeness + results (Gate 3), car select.

import { VIEW, CAR, RACE, clamp } from "./config.js";
import { buildTrack, nearestIndex, lateralOffset, sectionAt, HALF_WIDTH } from "./track-layout.js";
import { buildCoast } from "./terrain.js";
import { buildScenery } from "./scenery.js";
import { buildCheckpoints } from "./checkpoint.js";
import { makeCar, stepVehicle, placeOnTrack, speedOf, collideCars } from "./vehicle-physics.js";
import { surfaceAt, setTideLevel } from "./track-surface.js";
import { makeCamera, snapCamera, updateCamera, makeProjector } from "./projection.js";
import { makeInput } from "./same-frame-input.js";
import { makeClock, advance } from "./fixed-timestep.js";
import { renderScene } from "./renderer.js";
import { makeTide, updateTide, tideInfo } from "./tide.js";
import { makeRival, registerField, GRID_LANES } from "./ai.js";
import { buildMinimap } from "./minimap.js";
import { makeHud, updateHud, updateMinimapPanel, fmtTime, showToast } from "./hud.js";
import {
  makeRaceState, makeProgress, updateProgress, updateOrder, positionOf, progressOf,
  resetRaceState, onRaceEnd, raceTable,
} from "./lap-manager.js";
import { updateDrift, resetDrift } from "./drift.js";
import { makeBoost, updateBoost, applyBoostImpulse, resetBoost, takeBoostEvents } from "./boost.js";
import { makeDrafting, updateDrafting, applyDraftImpulse, resetDrafting, takeDraftEvents } from "./drafting.js";
import { makeNos, makePickups, updatePickups, updateNos, applyNosImpulse, resetNos, resetPickups } from "./nos.js";
import { makeWave, updateWave, waveEffectAt, applyWaveDrag } from "./wave.js";
import { makeMastery, recordLap, recordRaceTick, recordCollision, finishRace } from "./medals.js";
import {
  makeChampionship, currentAct, actRivalStrength, applyPersonality, personaInput, recordRaceResult,
} from "./championship.js";
import { ROSTER, makeCarSelect } from "./car-select.js";
import { makeCountdown } from "./countdown.js";
import "./results.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
canvas.width = VIEW.w;
canvas.height = VIEW.h;

// URL parameters. ?shot=<name> stages a deterministic frame for a capture (the world is real,
// the camera and field position are chosen) instead of letting the player drive.
const params = new URLSearchParams(window.location.search);
const shotName = params.get("shot");
const shotAt = Number.parseFloat(params.get("p") ?? "0.5");

// ---------- world ----------
const track = buildTrack();
const halfWidth = HALF_WIDTH;
const coast = buildCoast(track);
const scenery = buildScenery(track, coast, halfWidth);
const checkpoints = buildCheckpoints(track);

const camera = makeCamera();
const tide = makeTide();
const clock = makeClock();
const input = makeInput(window);
const hud = makeHud(document);
const countdown = makeCountdown(document);
const mini = buildMinimap(track, 228, 196);

// ---------- systems (created once, reset per race) ----------
const boostSys = makeBoost();
const draftSys = makeDrafting();
const nosSys = makeNos();
let nosPickups = makePickups(track);
const waveSys = makeWave();
const mastery = makeMastery();
const champ = makeChampionship();

const world = { track, halfWidth, scenery, cars: [], tide: 0, coast, nosPickups, wave: waveSys };

// ---------- grid (rebuildable: car select swaps the whole field) ----------
let player = null;
let rivals = [];
let cars = [];
let race = null;
let selectedCarId = "vega";
let usedShortcut = false;
let paused = false;
let frozen = false;
let elapsed = 0;
let lastHud = 0;
let driftScore = 0;
let boostPct = 0;
let drifting = false;
let nosPct = 0;
let nosActive = false;
let wasInWave = false;

function buildGrid(selectedId) {
  const sel = ROSTER.find((r) => r.id === selectedId) || ROSTER[0];
  selectedCarId = sel.id;
  const others = ROSTER.filter((r) => r.id !== sel.id);
  player = makeCar({
    x: 0, y: 0, name: sel.name, paint: sel.paint, trim: sel.trim,
    number: sel.number, body: sel.body, isPlayer: true,
  });
  player.id = "player";
  player.spec = sel.spec;
  player.rosterId = sel.id;
  rivals = others.map((d, i) => {
    const r = makeRival(d, track, track.length - 26 - i * 14, d.lane);
    r.spec = d.spec;
    r.rosterId = d.id;
    return r;
  });
  cars = [player, ...rivals];
  placeOnTrack(player, track, track.length - 8, 0, 0);
  rivals.forEach((r, i) => placeOnTrack(r, track, track.length - 24 - i * 22, GRID_LANES[i], 0));
  cars.forEach((c) => {
    c.px = c.x; c.py = c.y;
    const idx = nearestIndex(track, c.x, c.y);
    makeProgress(c, track.points[idx].dist);
    c.progress.lap = 0;
    c.progress.next = 0;
  });
  const strength = actRivalStrength(champ);
  rivals.forEach((r) => applyPersonality(r, strength));
  registerField(cars);
  race = makeRaceState(track, checkpoints, cars, RACE.laps);
  resetBoost(boostSys);
  resetDrafting(draftSys);
  resetNos(nosSys);
  resetPickups(nosPickups);
  resetDrift(player);
  elapsed = 0; driftScore = 0; boostPct = 0; drifting = false; usedShortcut = false; nosPct = 0; nosActive = false;
  tide.phase = 0; tide.t = 0; tide.level = 0.08;
  world.cars = cars;
  snapCamera(camera, player.x, player.y);
}

function startRace(id) {
  buildGrid(id);
  select.hide();
  input.resetAll();
  countdown.run(() => {
    frozen = false;
    showToast(hud, "RACE START", performance.now());
  });
}

const select = makeCarSelect(document, ROSTER, { onStart: (id) => startRace(id) });

// Boot grid (default car) so the track renders behind the select screen.
buildGrid("vega");

// Race-end: fold the result into mastery + championship, toast new medals.
onRaceEnd((r) => {
  const pos = positionOf(r, player);
  const fin = finishRace(mastery, {
    position: pos, totalTime: r.time, bestLap: r.bestLap, driftScore: boostSys.driftScore,
    nearMisses: draftSys.nearMisses, cleanLaps: mastery.cleanLaps, laps: r.totalLaps,
    perfectDrifts: boostSys.perfectDrifts, draftOvertakes: draftSys.draftOvertakes,
    tidePhase: tideInfo(tide).id, usedShortcut, gapToWinner: 0, actsWon: 0,
  });
  const rows = raceTable(r);
  const field = rows.filter((row) => !row.isPlayer).map((row) => ({ name: row.name, position: row.position }));
  recordRaceResult(champ, {
    position: pos, field, playerName: player.name, bestLap: r.bestLap, driftScore: boostSys.driftScore,
    masteryRating: fin.masteryRating, usedShortcut,
  });
  if (fin && fin.newMedals) {
    for (const m of fin.newMedals) showToast(hud, "MEDAL: " + (m.name || String(m)), performance.now());
  }
});

/** Stage a mid-race frame for a capture: real cars, real road, chosen lap position. */
function stageShot(name) {
  if (name === "countdown") {
    countdown.show("3");
    frozen = true;
    window.__shotReady = true;
    return;
  }
  if (name === "go") {
    countdown.show("GO!");
    frozen = true;
    window.__shotReady = true;
    return;
  }
  if (name === "select") {
    select.show();
    frozen = true;
    window.__shotReady = true;
    return;
  }
  if (name === "finish") {
    stageFinish();
    return;
  }
  if (name === "nos") {
    stageNos();
    return;
  }
  if (name === "contact") {
    stageContact();
    return;
  }
  const approx = Math.max(0, Math.min(0.995, shotAt));
  const dist = approx * track.length;
  const isChallenge = name === "challenge";
  const isOvertake = name === "overtake";
  const offsets = isOvertake ? [9, -8, 16, -13, 21] : [20, -16, 28, -24, 36];
  const lanes = isOvertake ? [-3.2, 2.8, -1.4, 3.2, 0.2] : [-3.2, 2.8, -1.6, 3.4, 0.4];
  const speeds = isOvertake ? [47, 45, 48, 44, 49] : [45, 44, 46, 43, 47];
  placeOnTrack(player, track, dist, 0.6, 46);
  rivals.forEach((r, i) => placeOnTrack(r, track, dist + offsets[i], lanes[i], speeds[i]));
  cars.forEach((c) => {
    c.px = c.x; c.py = c.y;
    const idx = nearestIndex(track, c.x, c.y);
    c.progress.dist = track.points[idx].dist;
    c.progress.lap = 1;
    c.progress.next = 1;
    c.progress.prevDist = c.progress.dist;
    c.wheelSpin = 2.1;
  });
  elapsed = 96.42;
  race.time = 96.42;
  driftScore = 148;
  boostPct = 62;
  player.steer = 0.28;
  player.slip = 0.22;
  if (isChallenge) {
    tide.phase = 2; tide.t = 10; tide.level = 0.85;
  } else {
    tide.phase = 0; tide.t = 22; tide.level = 0.16;
  }
  setTideLevel(tide.level);
  world.tide = tide.level;
  updateWave(waveSys, tide.level, 1.2);
  if (isChallenge) waveSys.crest = Math.min(0.70, shotAt + 0.006);
  snapCamera(camera, player.x, player.y);
  updateCamera(camera, player, 0.016);
  if (name === "hero") {
    camera.zoom = 15.4;
  }
  frozen = true;
  window.__shotReady = true;
}

/** Stage a NOS-active frame: player mid-flame, bar part-filled, bottle visible. */
function stageNos() {
  const approx = Math.max(0, Math.min(0.995, shotAt));
  const dist = approx * track.length;
  placeOnTrack(player, track, dist - 15, 0, 52);
  rivals.forEach((r, i) => placeOnTrack(r, track, dist + 18 + i * 16, GRID_LANES[(i + 1) % 5], 50));
  cars.forEach((c) => {
    c.px = c.x; c.py = c.y;
    const idx = nearestIndex(track, c.x, c.y);
    c.progress.dist = track.points[idx].dist;
    c.progress.lap = 1;
    c.progress.next = 1;
    c.progress.prevDist = c.progress.dist;
    c.wheelSpin = 2.1;
  });
  nosSys.charge = 68;
  nosSys.active = true;
  player.nosActive = true;
  nosPct = 68;
  nosActive = true;
  tide.phase = 0; tide.t = 22; tide.level = 0.16;
  setTideLevel(tide.level);
  world.tide = tide.level;
  updateWave(waveSys, tide.level, 2.5);
  snapCamera(camera, player.x, player.y);
  updateCamera(camera, player, 0.016);
  frozen = true;
  window.__shotReady = true;
}

/** Stage two cars in genuine contact (discs overlap) but visibly separate. */
function stageContact() {
  const approx = Math.max(0, Math.min(0.995, shotAt));
  const dist = approx * track.length;
  placeOnTrack(player, track, dist, 0, 46);
  placeOnTrack(rivals[0], track, dist + 4.8, 0.8, 45);
  rivals.slice(1).forEach((r, i) => placeOnTrack(r, track, dist + 22 + i * 18, GRID_LANES[(i + 2) % 5], 46));
  cars.forEach((c) => {
    c.px = c.x; c.py = c.y;
    const idx = nearestIndex(track, c.x, c.y);
    c.progress.dist = track.points[idx].dist;
    c.progress.lap = 1;
    c.progress.next = 1;
    c.progress.prevDist = c.progress.dist;
    c.wheelSpin = 2.1;
  });
  player.bump = 0.24;
  rivals[0].bump = 0.24;
  tide.phase = 0; tide.t = 22; tide.level = 0.16;
  setTideLevel(tide.level);
  world.tide = tide.level;
  updateWave(waveSys, tide.level, 2.5);
  snapCamera(camera, player.x, player.y);
  updateCamera(camera, player, 0.016);
  frozen = true;
  window.__shotReady = true;
}

/** Stage a finished race for a capture: populate the race record, show results. */
function stageFinish() {
  const dist = track.length - 10;
  placeOnTrack(player, track, dist, 0.6, 0);
  rivals.forEach((r, i) => placeOnTrack(r, track, dist - 18 - i * 13, GRID_LANES[i], 0));
  cars.forEach((c) => {
    c.px = c.x; c.py = c.y;
    const idx = nearestIndex(track, c.x, c.y);
    c.progress.dist = track.points[idx].dist;
    c.progress.lap = RACE.laps;
    c.progress.next = checkpoints.length;
    c.progress.prevDist = c.progress.dist;
    c.wheelSpin = 0;
  });
  const order = [rivals[0], player, rivals[1], rivals[2], rivals[3], rivals[4]];
  const times = [281.2, 284.6, 289.1, 293.8, 298.4, 305.7];
  race.time = 305.7;
  elapsed = 305.7;
  race.finished = [];
  race.finishTimes = {};
  order.forEach((c, i) => {
    c.progress.finished = true;
    c.progress.finishTime = times[i];
    c.progress.lap = RACE.laps;
    c.progress.bestLap = 88 + i * 1.7;
    c.progress.lapTimes = [92.4, 91.1, 90.2];
    race.finished.push(c.id);
    race.finishTimes[c.id] = times[i];
  });
  race.bestLap = 89.7;
  race.lastLap = 90.2;
  race.ended = true;
  race.endReason = "all-finished";
  updateOrder(race);
  tide.phase = 0; tide.t = 22; tide.level = 0.16;
  setTideLevel(tide.level);
  world.tide = tide.level;
  updateWave(waveSys, tide.level, 2.5);
  snapCamera(camera, player.x, player.y);
  updateCamera(camera, player, 0.016);
  frozen = true;
  if (document.__tdlResults) document.__tdlResults.update(race);
  window.__shotReady = true;
}

function resetRace() {
  if (race) resetRaceState(race);
  buildGrid(selectedCarId);
  input.resetAll();
  showToast(hud, "RACE RESET", performance.now());
}

// ---------- simulation step ----------
function simStep(dt) {
  if (frozen) return;
  if (input.take("pause")) {
    paused = !paused;
    if (hud.pauseLayer) hud.pauseLayer.classList.toggle("show", paused);
  }
  if (paused) return;
  if (input.take("reset")) resetRace();

  elapsed += dt;
  updateTide(tide, dt);
  world.tide = tide.level;
  setTideLevel(tide.level);
  updateWave(waveSys, tide.level, dt);

  // --- player ---
  const pIdx = nearestIndex(track, player.x, player.y);
  const pSurf = surfaceAt(track, player.x, player.y, halfWidth, pIdx, tide.level);
  player.px = player.x; player.py = player.y;
  player.braking = input.held.down && speedOf(player) > 2;
  if (pSurf.shortcut) usedShortcut = true;
  const pWave = waveEffectAt(waveSys, track, track.points[pIdx].dist, pIdx);
  if (pWave) pSurf.grip *= pWave.gripMul;

  stepVehicle(player, {
    throttle: input.throttle(),
    steer: input.steer(),
    handbrake: input.held.handbrake,
  }, pSurf, dt);

  // Drift state (Gate 2) + drift charge / boost (Gate 5). boostSys is the HUD source of truth.
  updateDrift(player, dt, pSurf);
  updateBoost(boostSys, player, { handbrake: input.held.handbrake, boosting: input.held.boost, surface: pSurf }, dt);
  applyBoostImpulse(player, boostSys, dt);
  updatePickups(nosPickups, player, nosSys, dt);
  updateNos(nosSys, input.held.nos, dt);
  applyNosImpulse(player, nosSys, dt);
  player.nosActive = nosSys.active;
  nosPct = nosSys.charge;
  nosActive = nosSys.active;
  applyWaveDrag(player, pWave, dt);
  const inWave = !!pWave && pWave.strength > 0.3;
  if (inWave && !wasInWave) camera.shake = Math.max(camera.shake, 0.3);
  wasInWave = inWave;
  drifting = boostSys.drifting;
  driftScore = boostSys.driftScore;
  boostPct = Math.min(boostSys.charge, player.spec ? player.spec.boost : 100);
  const boostEvents = takeBoostEvents(boostSys);
  if (boostEvents) {
    for (const ev of boostEvents) {
      if (ev.type === "perfect") showToast(hud, "PERFECT DRIFT +" + ev.points, performance.now());
    }
  }

  // --- rivals (personality layer on the shared brain, tide-aware) ---
  const tideInf = tideInfo(tide);
  for (const r of rivals) {
    const idx = nearestIndex(track, r.x, r.y);
    const s = surfaceAt(track, r.x, r.y, halfWidth, idx, tide.level);
    r.px = r.x; r.py = r.y;
    const rWave = waveEffectAt(waveSys, track, track.points[idx].dist, idx);
    if (rWave) s.grip *= rWave.gripMul;
    stepVehicle(r, personaInput(r, track, dt, tideInf), s, dt);
    applyWaveDrag(r, rWave, dt);
  }

  // --- drafting (Gate 5): slipstream + near-miss, after the field has moved ---
  updateDrafting(draftSys, player, rivals, track, boostSys, dt);
  applyDraftImpulse(player, draftSys, dt);
  const draftEvents = takeDraftEvents(draftSys);
  if (draftEvents) {
    for (const ev of draftEvents) {
      if (ev.type === "nearmiss" || ev.type === "near-miss") showToast(hud, "NEAR MISS +" + ev.points, performance.now());
    }
  }

  // --- car-car collisions: contact bounces the cars apart (never fuses) ---
  const preBump = player.bump;
  collideCars(cars);
  if (player.bump > preBump) {
    camera.shake = Math.max(camera.shake, 0.35);
    recordCollision(mastery);
  }

  // --- boundaries: soft wall at the road edge, hard at the verge ---
  for (const c of cars) {
    const idx = nearestIndex(track, c.x, c.y);
    const lat = lateralOffset(track, idx, c.x, c.y);
    const limit = halfWidth + 3.5;
    if (Math.abs(lat) > limit) {
      const over = Math.abs(lat) - limit;
      const p = track.points[idx];
      const sgn = Math.sign(lat);
      c.x -= p.nx * sgn * over;
      c.y -= p.ny * sgn * over;
      const vOut = c.vx * p.nx * sgn + c.vy * p.ny * sgn;
      if (vOut > 0) {
        c.vx -= p.nx * sgn * vOut * 1.35;
        c.vy -= p.ny * sgn * vOut * 1.35;
        if (c.isPlayer && c.bump <= 0) recordCollision(mastery);
        c.bump = Math.max(c.bump, 0.25);
      }
      if (c.isPlayer) camera.shake = Math.min(1, camera.shake + 0.25);
    }
  }

  // --- lap progress ---
  for (const c of cars) {
    const idx = nearestIndex(track, c.x, c.y);
    const d = track.points[idx].dist;
    const ev = updateProgress(race, c, d, dt);
    if (ev === "lap" && c.isPlayer) {
      if (c.progress.lap >= 1) {
        race.lastLap = elapsed - race.lapStart;
        if (!race.bestLap || race.lastLap < race.bestLap) race.bestLap = race.lastLap;
      }
      race.lapStart = elapsed;
      recordLap(mastery, { time: race.lastLap });
      if (c.progress.lap >= race.totalLaps) {
        showToast(hud, "RACE COMPLETE", performance.now());
      } else {
        showToast(hud, "LAP " + (c.progress.lap + 1), performance.now());
      }
    }
    if (ev === "cp" && c.isPlayer) camera.shake = Math.max(camera.shake, 0.12);
  }

  // --- mastery tick (running bests) ---
  recordRaceTick(mastery, {
    drift: boostSys.bestDrift, driftScore: boostSys.driftScore,
    charge: boostSys.charge, nearMisses: draftSys.nearMisses, drafting: draftSys.active,
  });

  updateOrder(race);
  updateCamera(camera, player, dt);
}

// ---------- render ----------
function render(now) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, VIEW.w, VIEW.h);

  const proj = makeProjector(camera, VIEW);
  ctx.save();
  if (proj.shakeX || proj.shakeY) ctx.translate(proj.shakeX, proj.shakeY);
  renderScene(ctx, VIEW, proj, world, now);
  ctx.restore();

  // Draw a subtle vignette to hold focus on the road.
  const vg = ctx.createRadialGradient(VIEW.w / 2, VIEW.h / 2, VIEW.h * 0.5, VIEW.w / 2, VIEW.h / 2, VIEW.h * 1.05);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.30)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
}

function hudSnapshot(now) {
  const kmh = speedOf(player) * 3.6;
  const ti = tideInfo(tide);
  const idx = nearestIndex(track, player.x, player.y);
  const dist = track.points[idx].dist;
  const sec = sectionAt(track, dist);
  const surf = surfaceAt(track, player.x, player.y, halfWidth, idx, tide.level);

  let grip = 1, gear = "N";
  if (speedOf(player) < 0.5) gear = player.progress && input.throttle() < 0 ? "R" : "N";
  else if (kmh < 45) gear = "1";
  else if (kmh < 95) gear = "2";
  else if (kmh < 145) gear = "3";
  else if (kmh < 195) gear = "4";
  else gear = "5";

  // gear from speed bands, not surface
  grip = surf.grip;

  return {
    position: positionOf(race, player),
    lap: Math.min(race.totalLaps, player.progress.lap + 1),
    time: elapsed,
    cpTotal: checkpoints.length,
    cpPassed: player.progress.next,
    tide: ti,
    kmh,
    gear,
    driftPct: clamp(driftScore % 300 / 3, 0, 100),
    driftScore: Math.floor(driftScore),
    boostPct,
    surface: surf.label,
    grip,
    drafting: draftSys.active,
    draftGap: draftSys.gap,
    nosPct,
    nosActive,
    nosReady: nosPct > 0 && !nosActive,
    sector: sec.label,
  };
}

function frame(now) {
  const dt = (now - (frame._last || now)) / 1000;
  frame._last = now;

  advance(clock, dt, simStep);
  render(now / 1000);

  if (now - lastHud > 60) {
    updateHud(hud, hudSnapshot(now), now);
    updateMinimapPanel(hud, mini, track, cars, player.id);
    lastHud = now;
  }
  requestAnimationFrame(frame);
}

// expose a tiny hook so headless capture can settle the world deterministically
window.__TIDELINE__ = {
  step(n = 1) { for (let i = 0; i < n; i += 1) simStep(1 / 120); },
  state() { return { elapsed, speed: speedOf(player), position: positionOf(race, player), lap: player.progress.lap }; },
  countdown() { return { active: countdown.isActive() }; },
  cars() { return cars.map((c) => ({ id: c.id || c.rosterId || c.name, x: Math.round(c.x * 100) / 100, y: Math.round(c.y * 100) / 100, speed: Math.round(speedOf(c) * 100) / 100, bump: Math.round(c.bump * 100) / 100, nos: !!c.nosActive })); },
  wave() { const idx = nearestIndex(track, player.x, player.y); const wv = waveEffectAt(waveSys, track, track.points[idx].dist, idx); return { crest: Math.round(waveSys.crest * 1000) / 1000, strength: Math.round(waveSys.strength * 100) / 100, period: waveSys.period, speed: Math.round(speedOf(player) * 100) / 100, inWave: !!wv, gripMul: wv ? Math.round(wv.gripMul * 100) / 100 : 1 }; },
  setPaused(v) { paused = v; },
  setFrozen(v) { frozen = v; },
  stage: stageShot,
  reset: resetRace,
  selectCar(id) { startRace(id); return selectedCarId; },
  selectedCar() { return selectedCarId; },
  probe(x, y, z) {
    const pr = makeProjector(camera, VIEW);
    const s = pr.p(x, y, z || 0);
    return { x: s.x, y: s.y, zoom: camera.zoom, cam: { x: camera.x, y: camera.y } };
  },
  trackInfo() {
    const p = track.points[2];
    const q = track.points[0];
    return { line: { x: p.x, y: p.y }, start: { x: q.x, y: q.y }, len: track.length };
  },
};

// Boot: show the car select unless a capture URL is staging a frame.
if (shotName) stageShot(shotName);
else { select.show(); frozen = true; }

requestAnimationFrame(frame);
