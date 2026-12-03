// Atmosphere and life: slow cloud shadows drifting across the island, and a few gulls turning
// over the water. Both are drawn in screen space on top of the world but under the HUD, and both
// are cheap: fixed counts, deterministic seeds, no per-frame allocation.
//
// The cloud shadows are what give the flat isometric board its sense of height and time passing;
// the gulls are what stop the sea from reading as wallpaper.

import { rand } from './config.js';

const CLOUDS = 6;
const GULLS = 12;

/** Soft dark patches sweeping the ground, lit from the same top-left sun as everything else. */
export function drawCloudShadows(ctx, view, t) {
  ctx.save();
  for (let i = 0; i < CLOUDS; i += 1) {
    const speed = 7 + rand(i * 2.3) * 9;
    const seedX = rand(i * 5.1) * (view.w + 700) - 350;
    const x = ((seedX + t * speed) % (view.w + 700)) - 350;
    const y = 60 + rand(i * 7.7) * (view.h - 120) + Math.sin(t * 0.25 + i) * 18;
    const rx = 150 + rand(i * 3.9) * 170;
    const ry = rx * (0.30 + rand(i * 1.7) * 0.14);
    const a = 0.055 + rand(i * 8.3) * 0.045;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
    g.addColorStop(0, `rgba(6,26,34,${a})`);
    g.addColorStop(0.62, `rgba(6,26,34,${a * 0.55})`);
    g.addColorStop(1, 'rgba(6,26,34,0)');
    ctx.fillStyle = g;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, 6.2832);
    ctx.fill();
    ctx.restore();
    // a second blob so the shadow has a lumpy outline, not a perfect ellipse
    const x2 = x + rx * 0.52, y2 = y + ry * 0.22, r2 = rx * 0.58;
    const g2 = ctx.createRadialGradient(x2, y2, 0, x2, y2, r2);
    g2.addColorStop(0, `rgba(6,26,34,${a * 0.9})`);
    g2.addColorStop(1, 'rgba(6,26,34,0)');
    ctx.fillStyle = g2;
    ctx.save();
    ctx.translate(x2, y2);
    ctx.scale(1, ry / rx);
    ctx.beginPath();
    ctx.arc(0, 0, r2, 0, 6.2832);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/** Gulls: two-stroke wings, flapping at their own rate, drifting on a slow loop. The first two are hero gulls anchored above the finish line and the straight. */
export function drawGulls(ctx, view, t) {
  ctx.save();
  ctx.lineCap = 'round';
  const anchors = [
    { ax: view.w * 0.30, ay: view.h * 0.15, r: 46 },
    { ax: view.w * 0.72, ay: view.h * 0.13, r: 52 },
  ];
  for (let i = 0; i < GULLS; i += 1) {
    const speed = 9 + rand(i * 4.1 + 3) * 12;
    const baseY = 90 + rand(i * 6.3 + 2) * (view.h * 0.45);
    let x, y, s;
    if (i < 2) {
      const a = anchors[i];
      const ang = t * 0.35 + i * 2.1;
      x = a.ax + Math.cos(ang) * a.r;
      y = a.ay + Math.sin(ang) * a.r * 0.45;
      s = 10 + rand(i * 3.7 + 4) * 2.5;
    } else {
      x = ((rand(i * 2.7 + 1) * (view.w + 400) + t * speed) % (view.w + 400)) - 200;
      y = baseY + Math.sin(t * 0.6 + i * 1.9) * 16;
      s = 5.5 + rand(i * 3.7 + 4) * 4.5;
    }
    const flap = Math.sin(t * (5.2 + rand(i * 1.3) * 2.6) + i * 2.2);
    ctx.strokeStyle = `rgba(244,251,250,${0.65 + rand(i * 5.9) * 0.3})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - s, y + flap * s * 0.42);
    ctx.quadraticCurveTo(x - s * 0.42, y - s * 0.34 + flap * s * 0.3, x, y);
    ctx.quadraticCurveTo(x + s * 0.42, y - s * 0.34 + flap * s * 0.3, x + s, y + flap * s * 0.42);
    ctx.stroke();
  }
  ctx.restore();
}
