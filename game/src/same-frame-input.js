// Same-frame input: key state is captured in the keydown handler and read by the very next
// physics step of the same frame — no polling delay, no one-frame lag on a tap.
//
// A tap that arrives and is released between two frames still registers, because presses are
// latched into `edges` and consumed once per fixed step.

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'handbrake',
  ShiftLeft: 'boost', ShiftRight: 'boost',
  KeyN: 'nos',
  KeyR: 'reset',
  Escape: 'pause',
  KeyP: 'pause',
};

export function makeInput(target) {
  const held = { up: false, down: false, left: false, right: false, handbrake: false, boost: false, nos: false };
  const edges = { reset: false, pause: false };
  let anyPressAt = -1;

  function down(e) {
    const k = KEYMAP[e.code];
    if (!k) return;
    if (k === 'reset' || k === 'pause') {
      if (!e.repeat) edges[k] = true;
    } else {
      held[k] = true;
    }
    anyPressAt = performance.now();
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  }

  function up(e) {
    const k = KEYMAP[e.code];
    if (!k) return;
    if (k === 'reset' || k === 'pause') return;
    held[k] = false;
  }

  target.addEventListener('keydown', down, { passive: false });
  target.addEventListener('keyup', up);
  target.addEventListener('blur', () => {
    for (const k of Object.keys(held)) held[k] = false;
  });

  return {
    held,
    /** Consume a one-shot edge (reset / pause). True at most once per press. */
    take(edge) {
      if (!edges[edge]) return false;
      edges[edge] = false;
      return true;
    },
    /** Steering axis, -1 left .. +1 right, summed so opposite keys cancel. */
    steer() {
      return (held.right ? 1 : 0) - (held.left ? 1 : 0);
    },
    throttle() {
      return (held.up ? 1 : 0) - (held.down ? 1 : 0);
    },
    resetAll() {
      for (const k of Object.keys(held)) held[k] = false;
      edges.reset = false;
      edges.pause = false;
    },
    lastPressAt() { return anyPressAt; },
  };
}
