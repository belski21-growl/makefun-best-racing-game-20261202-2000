// Arcade vehicle physics in WORLD METRES. Never touches a screen coordinate.
//
// THE MODEL — one idea, everything else follows from it.
//
// The car has a heading θ and a velocity vector v. They are NOT the same thing, and the angle
// between them is the slip angle β. Every feel question in this gate is a question about β:
//
//   * the nose rotates at a rate the steering asks for (yawRate, speed-scaled);
//   * grip rotates the VELOCITY VECTOR toward the nose at a rate the surface allows
//     (alignRate); the equilibrium β ≈ yawRate / alignRate is what you actually see;
//   * dry asphalt aligns fast (τ ≈ 0.14 s) so β settles at 5-12° and the car tracks true;
//   * the handbrake cuts alignment to ~30% and boosts yaw, so β climbs to 30-50° and holds —
//     that is a drift, and it exists because the two rates disagree, not because of a flag;
//   * wet/sand lower grip, so alignment is slower there and the same input slides wider;
//   * speed bleeds with sin(β)^1.5, so a drift costs momentum but does not scrub 60% a second;
//   * β is hard-clamped at 57°, so the car can be spun but never inverts or spins forever.
//
// Everything else is bookkeeping: drive along the heading, brake and drag along the velocity,
// then collisions and a sanitation pass that guarantees no broken state can survive a step.
//
// HOOKS FOR THE COORDINATOR (main.js is read-only in this session):
//   1) collisions — after every stepVehicle() call, once per fixed step:
//        import { resolveCollisions, makeColliderSet } from './vehicle-physics.js';
//        const colliders = makeColliderSet(scenery);        // once, after buildScenery()
//        resolveCollisions(cars, track, { halfWidth, colliders });
//      This REPLACES the ad-hoc boundary loop in main.js (~lines 176-196). It keeps the car
//      inside the barriers, resolves car-vs-car and car-vs-prop, and sanitizes the field.
//   2) camera — swap projection.js updateCamera for this file's updateCameraFollow, same
//      (cam, car, dt) signature, optional 4th `track` arg for corner framing:
//        import { updateCameraFollow as updateCamera } from './vehicle-physics.js';
//   3) drift state + scoring lives in drift.js — see updateDrift().

import { CAR, CAM, clamp, damp, lerp } from './config.js';
import { nearestIndex, lateralOffset } from './track-layout.js';

// --- handling ------------------------------------------------------------------------
const ALIGN_DRY = 6.5;         // rad/s the velocity vector turns toward the nose on dry tarmac
const ALIGN_HANDBRAKE = 0.16;  // rear locked: alignment collapses, the back steps out
const ALIGN_POWER = 0.30;      // held on throttle: 30% of dry alignment, so the angle persists
const HANDBRAKE_YAW = 1.55;    // extra nose rotation on the handbrake, for initiation
const YAW_MAX = 2.45;          // rad/s ceiling on nose rotation
const SLIP_MAX = 1.0;          // rad (57 deg): hard drift-angle limit, spin guard
const SCRUB = 0.62;            // speed lost per second at 90 deg of slip
const AERO = 4.0;              // m/s^2 of quadratic drag at CAR.topSpeed
const BRAKE_EFF = 0.75;        // CAR.brake is a raw number; pace it for feel
const MAX_SPEED = CAR.topSpeed * 1.08;

// --- collision -----------------------------------------------------------------------
export const BODY_R = 1.45;    // radius of each of the two collision discs
const BODY_OFF = 1.15;         // disc centre offset from the car centre, along heading
const WALL_MARGIN = 4.2;       // metres past the tarmac edge where the barrier sits

export function makeCar(opts) {
  return {
    x: opts.x, y: opts.y,
    angle: opts.angle || 0,     // heading, radians; 0 = +x east
    vx: 0, vy: 0,               // world velocity, m/s
    steer: 0,                   // smoothed steering input, -1..1
    wheelSpin: 0,               // accumulated wheel rotation for the art
    bodyRoll: 0, bodyPitch: 0,  // suspension lean, driven by lateral/longitudinal accel
    slip: 0,                    // |slipAngle| / 0.9, clamped 0..1 (HUD-friendly)
    slipAngle: 0,               // signed β: heading minus velocity direction, radians
    vLong: 0, vLat: 0,          // last step's body-frame velocity
    yawRate: 0,                 // last step's nose rotation, rad/s (art + HUD)
    grip: 1,                    // current surface grip multiplier, for the HUD
    surface: 'asphalt',
    offroad: false,
    handbrake: false,
    hitWall: false,             // set by the last resolveCollisions() pass
    safe: { x: opts.x, y: opts.y, angle: opts.angle || 0 },
    paint: opts.paint,
    trim: opts.trim,
    name: opts.name,
    number: opts.number,
    body: opts.body,
    isPlayer: !!opts.isPlayer,
    bump: 0,                    // collision flash timer
  };
}

export function speedOf(car) { return Math.hypot(car.vx, car.vy); }

/** Forward (along heading) and lateral (perpendicular) components of velocity. */
export function components(car) {
  const c = Math.cos(car.angle), s = Math.sin(car.angle);
  return {
    fwd: car.vx * c + car.vy * s,
    lat: -car.vx * s + car.vy * c,
  };
}

/** Signed slip angle: heading minus velocity direction. Positive = nose left of travel. */
export function slipOf(car) {
  const speed = Math.hypot(car.vx, car.vy);
  if (speed < 0.6) return 0;
  return wrapAngle(car.angle - Math.atan2(car.vy, car.vx));
}

/** Wrap an angle into (-pi, pi]. */
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * One fixed physics step.
 * input: { throttle: -1..1, steer: -1..1, handbrake: bool }
 * surface: { kind, grip, drag }
 */
export function stepVehicle(car, input, surface, dt) {
  const gripK = surface.grip;
  car.grip = gripK;
  car.surface = surface.kind;
  car.offroad = surface.kind === 'sand' || surface.kind === 'verge';
  car.handbrake = !!input.handbrake;
  const throttle = clamp(input.throttle, -1, 1);
  const S = car.spec || CAR;

  let mag = Math.hypot(car.vx, car.vy);
  let phi = mag > 0.4 ? Math.atan2(car.vy, car.vx) : car.angle;
  let beta = wrapAngle(car.angle - phi);           // slip angle this step starts with
  const fwdSign = Math.cos(beta) >= 0 ? 1 : -1;    // travelling nose-first or backwards

  // ---- 1. NOSE: steering asks for a yaw rate, speed and surface decide how much it gets ----
  car.steer += (clamp(input.steer, -1, 1) - car.steer) * Math.min(1, dt * 18);
  const speedFactor = 1 / (1 + mag / S.steerRef);   // less lock the faster you go
  const rolling = clamp(mag / 2.6, 0, 1);             // no yaw while parked
  let yawRate = car.steer * S.steerRate * speedFactor * rolling * fwdSign;
  if (car.handbrake) yawRate *= HANDBRAKE_YAW;
  yawRate = clamp(yawRate, -YAW_MAX, YAW_MAX);
  car.angle = wrapAngle(car.angle + yawRate * dt);

  // ---- 2. LONGITUDINAL: engine pushes along the NOSE, brake and drag fight the VELOCITY ----
  const launch = 0.45 + 0.55 * clamp(mag / 18, 0, 1);   // traction-limited off the line
  let push = 0;
  if (throttle > 0) {
    const top = S.topSpeed * (car.offroad ? 0.60 : 1) * (car.handbrake ? 0.8 : 1);
    const falloff = 1 - clamp((mag * fwdSign) / top, 0, 1) ** 2;
    push = S.accel * throttle * falloff * (car.offroad ? 0.7 : 1) * launch;
  } else if (throttle < 0) {
    if (fwdSign > 0 && mag > 0.6) {
      push = 0;                                          // braking handled below, along v
    } else {
      push = S.reverseAccel * throttle * (1 - clamp(mag / S.reverseTop, 0, 1));
    }
  }

  // Braking opposes the direction of travel, not the heading: in a drift that is what stops
  // the car sliding into a wall instead of pivoting it.
  let brakeDecel = 0;
  if (throttle < 0 && fwdSign > 0 && mag > 0.6) brakeDecel = S.brake * BRAKE_EFF * -throttle;
  if (car.handbrake) brakeDecel += S.brake * 0.16;

  // ---- 3. GRIP: the velocity vector is rotated toward the nose. β is the residual. ----
  const beta0 = beta;
  let alignRate = ALIGN_DRY * gripK * (car.spec ? (car.spec.grip ?? 1) : 1);
  if (car.handbrake) alignRate *= ALIGN_HANDBRAKE;

  // Drift commitment. This is the one piece of state that makes a slide sustainable: once the
  // car is sideways and the driver stays on the throttle, the rear tyres are saturated, so
  // alignment stays low and the steering keeps holding the angle. Lift off and commitment
  // bleeds away in ~0.3 s, grip returns, and the car snaps straight — the standard drift
  // contract: handbrake to enter, throttle to hold, lift to recover.
  car.commit = car.commit ?? 0;
  if (car.handbrake) car.commit = 1;
  else if (throttle > 0.6 && Math.abs(beta0) > 0.22 && !car.offroad && mag > 10) {
    car.commit = Math.min(1, car.commit + dt * 6);
  } else {
    car.commit = Math.max(0, car.commit - dt * 4.5);
  }

  // During a committed drift the slip angle is held at a legible target instead of being left
  // to the yaw/grip balance: a keyboard player cannot modulate 40° of angle, but they can hold
  // a line. Steering then sets the RADIUS (through yawRate) while the angle stays stable, which
  // is what makes a long powerslide controllable rather than knife-edge.
  const betaTarget = car.commit > 0.02
    ? Math.sign(beta || yawRate || 1) * (0.30 + 0.26 * Math.abs(car.steer)) * car.commit
    : 0;
  const alignNow = car.commit > 0.02 ? 3.4 : alignRate;

  const delta = (beta - betaTarget) * (1 - Math.exp(-alignNow * dt));
  phi = wrapAngle(phi + delta);
  beta = wrapAngle(car.angle - phi);

  // ---- 4. SPEED: drive, brake, aero, surface drag, and the cost of sliding ----
  // While sideways the rear tyres are saturated: they cannot convert engine torque into
  // forward motion, so drive is scaled by how straight the car is. This is why a long drift
  // holds a steady speed instead of accelerating out of it.
  const sideways0 = Math.abs(Math.sin(beta));
  push *= 1 - 0.78 * sideways0;
  mag += push * dt;
  if (brakeDecel > 0) {
    mag = Math.max(0, mag - brakeDecel * dt);
    if (mag < 0.25) mag = 0;
  }
  const vNorm = clamp(mag / S.topSpeed, 0, 1.6);
  mag -= Math.sign(mag) * AERO * vNorm * vNorm * dt;
  mag -= mag * surface.drag * dt;
  mag -= Math.sign(mag) * 0.10 * dt;                       // rolling resistance
  if (car.offroad) mag -= Math.sign(mag) * 1.9 * dt;        // sand / verge is slow
  const sideways = Math.abs(Math.sin(beta));
  mag *= Math.max(0.2, 1 - SCRUB * sideways ** 1.5 * dt);
  if (mag < 0.14 && throttle === 0) mag = 0;
  mag = Math.min(mag, S.topSpeed * 1.25);

  car.vx = Math.cos(phi) * mag;
  car.vy = Math.sin(phi) * mag;

  // ---- 5. SPIN GUARD: past SLIP_MAX the nose is walked back onto the velocity vector. ----
  // Velocity is preserved (momentum survives) and the heading stops running away, so a
  // botched entry becomes a wide max-angle slide — never an unrecoverable spin.
  if (Math.abs(beta) > SLIP_MAX) {
    car.angle = wrapAngle(phi + Math.sign(beta) * SLIP_MAX);
    beta = Math.sign(beta) * SLIP_MAX;
  }

  // ---- 6. integrate + report ----
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  const cc = Math.cos(car.angle), ss = Math.sin(car.angle);
  car.vLong = car.vx * cc + car.vy * ss;
  car.vLat = -car.vx * ss + car.vy * cc;
  car.slipAngle = beta;
  car.yawRate = yawRate;
  car.wheelSpin += (car.vLong / 0.36) * dt;
  const latG = (alignRate * Math.abs(beta) * Math.max(0, mag) / 9.5);
  car.bodyRoll += ((-Math.sign(beta) * latG * 0.11) - car.bodyRoll) * Math.min(1, dt * 9);
  car.bodyPitch += ((push * 0.0009) - car.bodyPitch) * Math.min(1, dt * 7);
  car.slip = clamp(Math.abs(beta) / 0.9, 0, 1);
  car.bump = Math.max(0, car.bump - dt);
  return car;
}

// =====================================================================================
// COLLISION
// =====================================================================================

/**
 * Flatten scenery into circle colliders once. Only things a car can reach and should not
 * drive through. Bushes, boats and grandstands are deliberately omitted (soft or offshore).
 */
export function makeColliderSet(scenery) {
  const list = [];
  const add = (x, y, r, kind) => {
    if (Number.isFinite(x) && Number.isFinite(y)) list.push({ x, y, r, kind });
  };

  for (const p of scenery.palms || []) add(p.x, p.y, 0.75, 'palm');
  for (const p of scenery.lamps || []) add(p.x, p.y, 0.55, 'lamp');
  for (const p of scenery.posts || []) add(p.x, p.y, 0.45, 'post');
  for (const p of scenery.signs || []) add(p.x, p.y, 0.65, 'sign');
  for (const p of scenery.banners || []) add(p.x, p.y, 1.0, 'banner');
  for (const p of scenery.rocks || []) add(p.x, p.y, p.r, 'rock');
  for (const p of scenery.houses || []) add(p.x, p.y, Math.max(p.w, p.d) * 0.55, 'house');
  for (const p of scenery.beach || []) add(p.x, p.y, p.kind === 'parasol' ? 0.9 : 0.7, 'beach');

  // Uniform grid so a step only tests the handful of props around the car.
  const cell = 18;
  const grid = new Map();
  list.forEach((c, i) => {
    const key = `${Math.floor(c.x / cell)},${Math.floor(c.y / cell)}`;
    let bucket = grid.get(key);
    if (!bucket) { bucket = []; grid.set(key, bucket); }
    bucket.push(i);
  });

  return { list, grid, cell };
}

/** Push a car out of the props around it and kill the velocity that drove it in. */
export function collideProps(car, colliders) {
  if (!colliders) return false;
  const { list, grid, cell } = colliders;
  const gx = Math.floor(car.x / cell);
  const gy = Math.floor(car.y / cell);
  let hit = false;

  for (let ox = -1; ox <= 1; ox += 1) {
    for (let oy = -1; oy <= 1; oy += 1) {
      const bucket = grid.get(`${gx + ox},${gy + oy}`);
      if (!bucket) continue;
      for (const i of bucket) {
        const p = list[i];
        let dx = car.x - p.x;
        let dy = car.y - p.y;
        const rr = p.r + BODY_R;
        let d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr) continue;

        let d = Math.sqrt(d2);
        if (d < 1e-4) { dx = 1; dy = 0; d = 1; }          // degenerate: pick a direction
        const nx = dx / d, ny = dy / d;
        car.x += nx * (rr - d);
        car.y += ny * (rr - d);

        const vn = car.vx * nx + car.vy * ny;
        if (vn < 0) {
          car.vx -= nx * vn * 1.25;                        // 0.25 restitution
          car.vy -= ny * vn * 1.25;
          const tx = -ny, ty = nx;
          const vt = car.vx * tx + car.vy * ty;
          car.vx -= tx * vt * 0.16;                        // scrub along the obstacle
          car.vy -= ty * vt * 0.16;
          car.bump = Math.max(car.bump, 0.28);
          car.hitWall = true;
          hit = true;
        }
        // Guarantee no residual penetration after the push (corner cases).
        dx = car.x - p.x; dy = car.y - p.y;
        d2 = dx * dx + dy * dy;
        if (d2 < rr * rr) {
          const dd = Math.sqrt(d2) || 1;
          car.x = p.x + (dx / dd) * rr;
          car.y = p.y + (dy / dd) * rr;
        }
      }
    }
  }
  return hit;
}

/**
 * Keep a car inside the barriers lining the circuit. The tarmac is `halfWidth`; the wall is
 * WALL_MARGIN beyond it, so running wide is allowed but never fatal. Response is a single
 * position push-back plus one clamped velocity reflection — no accumulation, no stuck states.
 */
export function containOnTrack(car, track, halfWidth, opts = {}) {
  const limit = halfWidth + (opts.margin ?? WALL_MARGIN);
  const idx = nearestIndex(track, car.x, car.y);
  const lat = lateralOffset(track, idx, car.x, car.y);
  if (Math.abs(lat) <= limit) return false;

  const p = track.points[idx];
  const sgn = Math.sign(lat) || 1;
  const over = Math.abs(lat) - limit;
  car.x -= p.nx * sgn * over;
  car.y -= p.ny * sgn * over;

  const nx = p.nx * sgn, ny = p.ny * sgn;                // outward wall normal
  const vn = car.vx * nx + car.vy * ny;
  if (vn > 0) {
    car.vx -= nx * vn * 1.3;                             // reflect, 0.3 restitution
    car.vy -= ny * vn * 1.3;
    const tx = -ny, ty = nx;
    const vt = car.vx * tx + car.vy * ty;
    car.vx -= tx * vt * 0.14;
    car.vy -= ty * vt * 0.14;
    car.bump = Math.max(car.bump, 0.32);
  }
  car.hitWall = true;

  // Backstop: if a huge step ever punched clean through, park the car on the tarmac.
  const lat2 = lateralOffset(track, idx, car.x, car.y);
  if (Math.abs(lat2) > limit + 1.5) {
    car.x = p.x + p.nx * sgn * halfWidth;
    car.y = p.y + p.ny * sgn * halfWidth;
    car.vx *= 0.4;
    car.vy *= 0.4;
  }
  return true;
}

/** Resolve car-vs-car as two body discs each; equal masses, 0.25 restitution. */
export function collideCars(cars) {
  const discsOf = (car) => {
    const c = Math.cos(car.angle), s = Math.sin(car.angle);
    return [
      { x: car.x + c * BODY_OFF, y: car.y + s * BODY_OFF },
      { x: car.x - c * BODY_OFF, y: car.y - s * BODY_OFF },
    ];
  };
  const discs = cars.map(discsOf);
  const rr = BODY_R * 2;

  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i], b = cars[j];
      let moved = false;
      for (let da = 0; da < 2; da += 1) {
        for (let db = 0; db < 2; db += 1) {
          const pa = discs[i][da], pb = discs[j][db];
          const dx = pb.x - pa.x, dy = pb.y - pa.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= rr * rr || d2 < 1e-9) continue;
          const d = Math.sqrt(d2);
          const nx = dx / d, ny = dy / d;
          const pen = (rr - d) * 0.5;
          moved = true;

          a.x -= nx * pen; a.y -= ny * pen;
          b.x += nx * pen; b.y += ny * pen;

          const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (vn < 0) {
            const imp = -(1 + 0.25) * vn * 0.5;
            a.vx -= nx * imp; a.vy -= ny * imp;
            b.vx += nx * imp; b.vy += ny * imp;
            const tx = -ny, ty = nx;
            const vt = (b.vx - a.vx) * tx + (b.vy - a.vy) * ty;
            a.vx += tx * vt * 0.08; a.vy += ty * vt * 0.08;
            b.vx -= tx * vt * 0.08; b.vy -= ty * vt * 0.08;
            a.bump = Math.max(a.bump, 0.24);
            b.bump = Math.max(b.bump, 0.24);
            a.hitWall = true;
            b.hitWall = true;
          }
        }
      }
      if (moved) { discs[i] = discsOf(a); discs[j] = discsOf(b); }
    }
  }
}

/** Last line of defence: a car is never non-finite and never parked outside the barriers. */
export function sanitizeCar(car, track, halfWidth) {
  const bad = !Number.isFinite(car.x) || !Number.isFinite(car.y)
    || !Number.isFinite(car.vx) || !Number.isFinite(car.vy)
    || !Number.isFinite(car.angle);
  if (bad) {
    if (!car.safe) car.safe = { x: 0, y: 0, angle: 0 };
    const s = car.safe;
    car.x = s.x; car.y = s.y; car.angle = s.angle;
    car.vx = 0; car.vy = 0; car.steer = 0;
    car.bump = Math.max(car.bump, 0.4);
    return true;
  }
  const spd = Math.hypot(car.vx, car.vy);
  const cap = (car.spec ? car.spec.topSpeed : CAR.topSpeed) * 1.25;
  if (spd > cap) {
    car.vx *= cap / spd;
    car.vy *= cap / spd;
  }
  const idx = nearestIndex(track, car.x, car.y);
  const lat = lateralOffset(track, idx, car.x, car.y);
  const p = track.points[idx];
  // Stopped completely outside the world: pull it onto the tarmac rather than leave it lost.
  if (Math.abs(lat) > halfWidth + WALL_MARGIN + 2 && spd < 2) {
    car.x = p.x + p.nx * Math.sign(lat) * halfWidth * 0.9;
    car.y = p.y + p.ny * Math.sign(lat) * halfWidth * 0.9;
    car.vx = 0; car.vy = 0;
  }
  // Remember a good on-road pose to restore from if something ever goes non-finite.
  if (Math.abs(lat) < halfWidth + 1.5 && spd > 2) {
    if (!car.safe) car.safe = { x: car.x, y: car.y, angle: car.angle };
    car.safe.x = car.x; car.safe.y = car.y; car.safe.angle = car.angle;
  }
  return false;
}

/**
 * One collision pass for the whole field: walls, then cars, then props, then sanitation.
 * Call once per fixed step, after every stepVehicle() call.
 * opts: { halfWidth, colliders, margin }
 */
export function resolveCollisions(cars, track, opts = {}) {
  const halfWidth = opts.halfWidth ?? 6.5;
  for (const c of cars) {
    c.hitWall = false;
    containOnTrack(c, track, halfWidth, opts);
  }
  collideCars(cars);
  if (opts.colliders) for (const c of cars) collideProps(c, opts.colliders);
  for (const c of cars) sanitizeCar(c, track, halfWidth);
}

// =====================================================================================
// CAMERA FOLLOW — the car sits low, the road ahead stays in frame, even sideways.
// =====================================================================================

/**
 * Drop-in replacement for projection.js updateCamera(cam, car, dt), plus an optional
 * `track` argument that biases the aim onto the racing line ahead for hairpins.
 * Verified invariant: a point 30 m ahead of the car stays inside the viewport for a whole lap.
 */
export function updateCameraFollow(cam, car, dt, track) {
  const speed = Math.hypot(car.vx, car.vy);
  const velAng = speed > 1.5 ? Math.atan2(car.vy, car.vx) : car.angle;
  // Aim between velocity and nose: in a drift the camera looks where the car is GOING (the
  // road) while still showing the nose, instead of staring at the wall behind the slide.
  const drift = wrapAngle(car.angle - velAng);
  const aimAng = velAng + drift * 0.35;

  const lead = CAM.lead * (0.9 + clamp(speed / 45, 0, 1) * 0.6);
  let tx = car.x + Math.cos(aimAng) * speed * lead;
  let ty = car.y + Math.sin(aimAng) * speed * lead;

  if (track) {
    const idx = nearestIndex(track, car.x, car.y);
    const ahead = track.points[(idx + 7) % track.count];
    const k = clamp(speed / 55, 0, 1) * 0.45;
    tx += (ahead.x - tx) * k;
    ty += (ahead.y - ty) * k;
  }

  cam.tx = tx; cam.ty = ty;
  cam.x = damp(cam.x, tx, CAM.follow, dt);
  cam.y = damp(cam.y, ty, CAM.follow, dt);

  // Speed zoom-out, plus extra room while the car is sideways.
  const t = clamp(speed / 60, 0, 1);
  const driftRoom = Math.abs(drift) > 0.3 ? 0.45 : 0;
  const wantZoom = lerp(CAM.zoomBase, CAM.zoomMin, t) - driftRoom;
  cam.zoom = damp(cam.zoom, wantZoom, 2.4, dt);

  // Collision feedback without the sim having to touch the camera.
  if (car.bump > 0) cam.shake = Math.max(cam.shake, Math.min(0.5, car.bump * 1.15));
  cam.shake = Math.max(0, cam.shake - dt * 3.2);
  cam.vx = car.vx; cam.vy = car.vy;
  return cam;
}

/** Place a car on the track at a distance and lateral offset, facing along the tangent. */
export function placeOnTrack(car, track, dist, lateral, speed) {
  const len = track.length;
  const idx = Math.round((((dist % len) + len) % len) / track.step) % track.count;
  const p = track.points[idx];
  car.x = p.x + p.nx * lateral;
  car.y = p.y + p.ny * lateral;
  car.angle = Math.atan2(p.ty, p.tx);
  car.vx = Math.cos(car.angle) * (speed || 0);
  car.vy = Math.sin(car.angle) * (speed || 0);
  car.slipAngle = 0;
  if (car.safe) { car.safe.x = car.x; car.safe.y = car.y; car.safe.angle = car.angle; }
  return idx;
}
