// Fixed-timestep simulation clock. Rendering runs as fast as the display allows; the world
// advances in a fixed 1/120 s step so handling is identical on 60 Hz and 144 Hz screens, and
// a slow frame is caught up in several steps rather than teleporting the car.

export const STEP = 1 / 120;
const MAX_STEPS = 8;

export function makeClock() {
  return { acc: 0, simTime: 0, steps: 0, fps: 60, _fpsAcc: 0, _fpsN: 0 };
}

/**
 * Advance the accumulator and run `step(STEP)` for each whole fixed tick.
 * Returns how many steps ran this frame.
 */
export function advance(clock, frameDt, step) {
  // Cap the frame delta so a background tab does not fast-forward the race on return.
  const dt = Math.min(frameDt, 0.25);
  clock.acc += dt;
  let n = 0;
  while (clock.acc >= STEP && n < MAX_STEPS) {
    step(STEP);
    clock.acc -= STEP;
    clock.simTime += STEP;
    clock.steps += 1;
    n += 1;
  }
  if (clock.acc > STEP * MAX_STEPS) clock.acc = 0;

  clock._fpsAcc += dt;
  clock._fpsN += 1;
  if (clock._fpsAcc > 0.5) {
    clock.fps = clock._fpsN / clock._fpsAcc;
    clock._fpsAcc = 0;
    clock._fpsN = 0;
  }
  return n;
}

/** Alpha for interpolating between the last two fixed states when drawing. */
export function alpha(clock) {
  return clock.acc / STEP;
}
