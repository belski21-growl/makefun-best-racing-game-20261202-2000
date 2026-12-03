// World -> isometric screen projection, and the camera that frames it.
//
// The ONLY place world metres become screen pixels. Physics, AI and lap logic never see a
// screen coordinate; the renderer never sees a world number unconverted.

import { ISO, CAM, damp, clamp, lerp } from './config.js';

/** Screen offset (relative to the camera's world anchor) at zoom 1, for a world point. */
export function isoRaw(x, y, z) {
  return {
    sx: (x - y) * ISO.ax,
    sy: (x + y) * ISO.ay - z * ISO.az,
  };
}

/** Screen Y of the *ground* plane only — used for painter's-order depth sorting. */
export function depthOf(x, y) {
  return (x + y) * ISO.ay;
}

export function makeCamera() {
  return {
    x: 0, y: 0, z: 0,
    tx: 0, ty: 0,
    zoom: CAM.zoomBase,
    shake: 0,
    vx: 0, vy: 0,
  };
}

/** Snap the camera onto a world point (used on spawn/reset so no fly-in). */
export function snapCamera(cam, x, y) {
  cam.x = x; cam.y = y; cam.tx = x; cam.ty = y;
}

/**
 * Follow the car with speed-dependent lead and zoom. The aim point is offset along the car's
 * velocity so the player sits low on screen and the road ahead gets the space.
 */
export function updateCamera(cam, car, dt) {
  const speed = Math.hypot(car.vx, car.vy);
  const lead = cam.lead !== undefined ? cam.lead : CAM.lead;
  const aheadX = car.vx * lead;
  const aheadY = car.vy * lead;

  cam.tx = car.x + aheadX;
  cam.ty = car.y + aheadY;

  cam.x = damp(cam.x, cam.tx, CAM.follow, dt);
  cam.y = damp(cam.y, cam.ty, CAM.follow, dt);

  // Speed zoom-out: you see more road the faster you go, so corners never arrive blind.
  const t = clamp(speed / 55, 0, 1);
  const wantZoom = lerp(CAM.zoomBase, CAM.zoomMin, t);
  cam.zoom = damp(cam.zoom, wantZoom, 2.2, dt);

  cam.shake = Math.max(0, cam.shake - dt * 3.2);
  cam.vx = car.vx; cam.vy = car.vy;
}

/** Build a projector bound to a camera and canvas size. */
export function makeProjector(cam, view) {
  const cx = view.w / 2;
  const cy = view.h * CAM.anchorY;
  const anchor = isoRaw(cam.x, cam.y, 0);
  const z = cam.zoom;
  const sh = cam.shake * 5;

  return {
    cx, cy, z,
    /** world -> screen */
    p(x, y, zz) {
      const r = isoRaw(x, y, zz || 0);
      return { x: cx + (r.sx - anchor.sx) * z, y: cy + (r.sy - anchor.sy) * z };
    },
    /** metres -> screen pixels along the ground */
    s(m) { return m * z; },
    /** inverse: screen -> ground plane at elevation z0 (used for clicks/debug only) */
    unproject(px, py, z0) {
      const rxs = (px - cx) / z + anchor.sx;
      const rys = (py - cy) / z + anchor.sy + (z0 || 0) * ISO.az;
      const a = rxs / ISO.ax;   // x - y
      const b = rys / ISO.ay;   // x + y
      return { x: (b + a) / 2, y: (b - a) / 2 };
    },
    /** screen-space shake offset for this frame */
    shakeX: sh ? Math.sin(cam.shake * 41.3) * sh : 0,
    shakeY: sh ? Math.cos(cam.shake * 37.7) * sh : 0,
  };
}
