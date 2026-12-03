// TIDE — the four phases, the forecast, and the AI hints that go with them.
//
// GATE 4: the tide now DRIVES the track. tide.level is the single number the rest of the game
// reads: track-surface.js turns it into grip/drag for the asphalt, the flooded hairpin and the
// sandbar; shortcut.js turns it into how much of the cape cut is above water.
//
// Phase semantics:
//   low      water at its lowest: dry tarmac, firm sandbar      -> the cut is the fast line
//   rising   water climbing: tarmac soaking, bar narrowing      -> cut closes, hairpin slows
//   high     water at its peak: bar drowned, hairpin flooded    -> main route only
//   falling  water receding: bar re-emerges wet                 -> cut re-opens late in the phase
//
// Nothing here draws and nothing here touches the HUD: tideInfo() is plain state and
// tideAIHint() is a grip/line hint the AI can consume without importing the surface code.

import { SHORTCUT_LEVELS } from './shortcut.js';
import { setTideLevel } from './track-surface.js';

export const PHASES = [
  {
    id: 'low',
    label: 'LOW TIDE',
    forecast: 'SANDBAR OPEN — cut the cape on firm sand, ~1.3 s a lap',
  },
  {
    id: 'rising',
    label: 'RISING TIDE',
    forecast: 'SANDBAR CLOSING — sand narrowing, hairpin getting wet',
  },
  {
    id: 'high',
    label: 'HIGH TIDE',
    forecast: 'SANDBAR FLOODED — hairpin is soaked, take the long way',
  },
  {
    id: 'falling',
    label: 'FALLING TIDE',
    forecast: 'SANDBAR DRAINING — soft sand at first, firm by the end',
  },
];

/**
 * Seconds per phase. A 3-lap race runs ~140 s, so this shows LOW -> RISING -> HIGH in one race:
 * the player sees the tide take the shortcut away and soak the hairpin before the flag.
 */
const DURATION = 64;

/** Peak water level for each phase, 0..1. */
const LEVELS = [0.10, 0.44, 0.94, 0.48];

/**
 * How far the level travels toward the NEXT phase inside one phase (0..1 of the gap). Small on
 * purpose: a phase label must mean what it says. LOW spends its whole window low; only the last
 * part of FALLING actually firms the bar back up.
 */
const DRIFT = 0.34;

export function makeTide() {
  return { phase: 0, t: 0, duration: DURATION, level: LEVELS[0] };
}

/** Advance the clock and recompute the water level. */
export function updateTide(tide, dt) {
  tide.t += dt;
  if (tide.t >= tide.duration) {
    tide.t -= tide.duration;
    tide.phase = (tide.phase + 1) % PHASES.length;
  }
  const u = tide.t / tide.duration;
  const base = LEVELS[tide.phase];
  const next = LEVELS[(tide.phase + 1) % PHASES.length];
  tide.level = base + (next - base) * DRIFT * easeInOut(u);
  // Push the live level into the surface model. main.js already calls updateTide() every sim
  // step, so grip/drag/sandbar width update with no wiring in main.js at all.
  setTideLevel(tide.level);
  return tide;
}

function easeInOut(u) { return u < 0.5 ? 2 * u * u : 1 - ((-2 * u + 2) ** 2) / 2; }

/**
 * HUD/forecast state. The extra fields (soak, causeway) are additive: hud.js reads only
 * phase, forecast, level, progress, timeLeft and id, so no HUD edit is needed.
 */
export function tideInfo(tide) {
  const p = PHASES[tide.phase];
  const left = Math.max(0, tide.duration - tide.t);
  return {
    phase: p.label,
    id: p.id,
    forecast: p.forecast,
    level: tide.level,
    progress: tide.t / tide.duration,
    timeLeft: left,
    nextLabel: PHASES[(tide.phase + 1) % PHASES.length].label,
    /** 0..1 how wet the racing surface reads; for labels, not physics. */
    soak: soakOf(tide.level),
  };
}

/** Water on the road as 0..1, tuned so LOW reads dry and HIGH reads soaked. */
export function soakOf(level) {
  const lv = level ?? 0;
  return lv <= 0.15 ? 0 : lv >= 0.92 ? 1 : (lv - 0.15) / 0.77;
}

/** Is the sandbar cut usable at this exact level? Same thresholds as shortcut.js. */
export function causewayOpen(level) {
  return (level ?? 0) <= SHORTCUT_LEVELS.open;
}

/**
 * AI hint for a tide phase. Accepts a phase id, a phase index, or a tide object.
 *
 * The AI never sees the surface code: it gets a grip scale to plan corner speeds with, a line
 * bias for how tidy to drive, and a routing call for the cape cut.
 *
 *   grip       multiplier on the AI's target corner speed (1 = dry tarmac, full commitment)
 *   line       0 = free racing line, 1 = hug the centreline (wet, low-grip surface)
 *   causeway   'take' | 'avoid' | 'never' — whether the sandbar cut is worth routing through
 *   pace       multiplier on overall commitment; rivals back off when it is wet
 *
 * WIRING (coordinator, ai.js is not mine to edit). rivalInput(car, track, dt) currently builds
 *   laneTarget = Math.sin(car.ai.phase) * 2.4 + car.ai.target
 *   target     = targetSpeedAt(...) * car.ai.skill
 * and returns { throttle, steer, handbrake }. Add one argument and two multiplications:
 *
 *   export function rivalInput(car, track, dt, hint = null) {
 *     const line = hint ? hint.line : 0;
 *     const laneTarget = Math.sin(car.ai.phase) * 2.4 * (1 - 0.7 * line) + car.ai.target * (1 - 0.5 * line);
 *     const target = targetSpeedAt(...) * car.ai.skill * (hint ? hint.grip * hint.pace : 1);
 *   }
 *
 * and in main.js's rival loop: rivalInput(r, track, dt, tideAIHint(tide))
 * Routing through the cut itself is a lap-plan decision, so treat hint.causeway as advisory:
 * steer the aim point toward shortcutAim(t, level) only while hint.causeway === 'take' and the
 * car is inside lap 0.20-0.24 (entry window).
 */
export function tideAIHint(phase) {
  const id = typeof phase === 'string'
    ? phase
    : phase && typeof phase === 'object'
      ? PHASES[phase.phase % PHASES.length].id
      : PHASES[Math.max(0, Math.min(PHASES.length - 1, phase | 0))].id;

  switch (id) {
    case 'low':
      return {
        id,
        grip: 1.0,
        pace: 1.0,
        line: 0.0,
        causeway: 'take',
        note: 'Low water: dry tarmac, full commitment, cape cut is faster',
      };
    case 'rising':
      return {
        id,
        grip: 0.88,
        pace: 0.97,
        line: 0.45,
        causeway: 'avoid',
        note: 'Water climbing: tarmac damp, bar narrowing — go around the hairpin',
      };
    case 'high':
      return {
        id,
        grip: 0.72,
        pace: 0.93,
        line: 0.8,
        causeway: 'never',
        note: 'High water: flooded hairpin, single tidy line, no sand',
      };
    default: // falling
      return {
        id: 'falling',
        grip: 0.84,
        pace: 0.95,
        line: 0.55,
        causeway: 'avoid',
        note: 'Draining: sand still soft, stay on the road until it firms',
      };
  }
}
