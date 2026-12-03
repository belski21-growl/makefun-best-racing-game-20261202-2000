// The ocean and the landmass. The sea is drawn as depth-graded bands that follow the island's
// shoreline, so the coast reads as a real shelf: deep navy offshore, turquoise shallows, a foam
// line that breathes with the tide. Gate 1 placeholder tide = LOW, so the foam sits high.

import { PALETTE as P } from './config.js';

/** Draw the whole sea + shoreline. `t` is seconds; `tide` 0..1 (0 = low, 1 = high). */
export function drawOcean(ctx, proj, view, island, tide, t) {
  // Base deep water fills the frame.
  ctx.fillStyle = P.deep;
  ctx.fillRect(0, 0, view.w, view.h);
  const surge = Math.max(0, Math.min(1, (tide - 0.15) / 0.75));

  // Offshore banding: three flattened quads in screen space, offset from the island's centre.
  const centre = proj.p(235, 315, 0);
  const bands = [
    { k: 2.55, col: '#0a3f52' },
    { k: 1.95, col: '#0d5a6b' },
    { k: 1.45, col: '#17838c' },
    { k: 1.06, col: '#2fa9a6' },
  ];
  for (const b of bands) {
    ctx.fillStyle = b.col;
    ctx.beginPath();
    ctx.ellipse(centre.x, centre.y, proj.s(430 * b.k) * 0.72, proj.s(430 * b.k) * 0.42, 0, 0, 6.2832);
    ctx.fill();
  }

  // Moving wave crests: short bright strokes on a deterministic grid, no per-frame allocation.
  ctx.save();
  ctx.globalAlpha = 0.16 + surge * 0.22;
  ctx.strokeStyle = '#bfeee6';
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 46; i += 1) {
    const wx = -260 + ((i * 137) % 1120);
    const wy = -80 + ((i * 271) % 940);
    const ph = t * 0.7 + i * 1.7;
    const a = proj.p(wx + Math.sin(ph) * (8 + surge * 10), wy + Math.cos(ph * 0.8) * (6 + surge * 8), 0);
    ctx.beginPath();
    ctx.moveTo(a.x - 9 - surge * 7, a.y);
    ctx.quadraticCurveTo(a.x, a.y - 3.5 - surge * 3, a.x + 9 + surge * 7, a.y);
    ctx.stroke();
  }
  ctx.restore();

  // Landmass: warm sand shelf under a green interior, drawn as two island polygons.
  const sandOutline = island.map(([x, y]) => proj.p(x, y, 0));
  poly(ctx, sandOutline, P.sandDark);
  const inner = island.map(([x, y]) => {
    const cx = 235, cy = 330;
    return proj.p(cx + (x - cx) * 0.955, cy + (y - cy) * 0.955, 0.4);
  });
  poly(ctx, inner, P.sand);

  // Grass plateau inset from the sand.
  const grass = island.map(([x, y]) => {
    const cx = 245, cy = 320;
    return proj.p(cx + (x - cx) * 0.82, cy + (y - cy) * 0.80, 3.2);
  });
  poly(ctx, grass, P.grass);
  // Lighter grass patches for texture.
  ctx.save();
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 7; i += 1) {
    const gx = 60 + i * 78, gy = 150 + ((i * 133) % 420);
    const c = proj.p(gx, gy, 3.3);
    ctx.fillStyle = i % 2 ? '#4a8b60' : '#376b4c';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, proj.s(46), proj.s(22), 0, 0, 6.2832);
    ctx.fill();
  }
  ctx.restore();

  // Shore foam: a bright ribbon just outside the sand edge, bobbing with the tide.
  const lift = (1 - tide) * 5.5;
  ctx.save();
  ctx.globalAlpha = 0.75 + surge * 0.2;
  ctx.strokeStyle = P.foam;
  ctx.lineWidth = proj.s(2.2 + surge * 1.8);
  ctx.beginPath();
  island.forEach(([x, y], i) => {
    const cxo = 235, cyo = 330;
    const k = 1.045 + Math.sin(t * 0.9 + i) * 0.011 + lift * 0.004;
    const q = proj.p(cxo + (x - cxo) * k, cyo + (y - cyo) * k, 0);
    if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.globalAlpha = 0.35 + surge * 0.25;
  ctx.lineWidth = proj.s(4.6 + surge * 3.0);
  ctx.stroke();
  ctx.restore();
  void P.mid;
}

/** Lagoon: a turquoise inlet cut into the island, under the bridge. */
export function drawLagoon(ctx, proj, lagoon, t) {
  const pts = lagoon.map(([x, y]) => proj.p(x, y, 3.4));
  poly(ctx, pts, '#1f8f96');
  const inner = lagoon.map(([x, y]) => proj.p(365 + (x - 365) * 0.86, 220 + (y - 220) * 0.84, 3.5));
  poly(ctx, inner, '#33b3ac');
  // ripple lines
  ctx.save();
  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = '#d6fbf4';
  ctx.lineWidth = 1;
  for (let i = 0; i < 6; i += 1) {
    const a = proj.p(300 + i * 22, 150 + ((i * 31) % 170), 3.4);
    const b = proj.p(320 + i * 22 + Math.sin(t + i) * 4, 160 + ((i * 37) % 170), 3.4);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.restore();
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}
