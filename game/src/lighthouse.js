// The lighthouse on the east point — the signature landmark. Sits proud of the headland, so it
// is drawn with its own depth key and a rotating lamp glow that sweeps the sea.

import { PALETTE as P } from './config.js';

export const LIGHTHOUSE = { x: 604, y: 522, h: 30, r: 5.2 };

export function drawLighthouse(ctx, proj, t) {
  const L = LIGHTHOUSE;
  const base = proj.p(L.x, L.y, 0);
  const top = proj.p(L.x, L.y, L.h);
  const w = proj.s(L.r);

  // Rock footing.
  ctx.fillStyle = '#585650';
  ctx.beginPath();
  ctx.ellipse(base.x, base.y + proj.s(0.6), w * 1.7, w * 0.76, 0, 0, 6.2832);
  ctx.fill();
  ctx.fillStyle = '#6d6a63';
  ctx.beginPath();
  ctx.ellipse(base.x, base.y, w * 1.4, w * 0.62, 0, 0, 6.2832);
  ctx.fill();

  // Tower: tapered body with alternating red/white bands.
  const bands = 5;
  const y0 = base.y;
  const y1 = top.y;
  for (let i = 0; i < bands; i += 1) {
    const ua = i / bands, ub = (i + 1) / bands;
    const ya = y0 + (y1 - y0) * ua;
    const yb = y0 + (y1 - y0) * ub;
    const wa = w * (1 - ua * 0.34);
    const wb = w * (1 - ub * 0.34);
    ctx.fillStyle = i % 2 === 0 ? '#f2efe4' : '#d8503c';
    ctx.beginPath();
    ctx.moveTo(base.x - wa, ya);
    ctx.lineTo(base.x - wb, yb);
    ctx.lineTo(base.x + wb, yb);
    ctx.lineTo(base.x + wa, ya);
    ctx.closePath();
    ctx.fill();
    // shaded right flank for volume
    ctx.fillStyle = 'rgba(20,40,50,0.20)';
    ctx.beginPath();
    ctx.moveTo(base.x + wa * 0.28, ya);
    ctx.lineTo(base.x + wb * 0.28, yb);
    ctx.lineTo(base.x + wb, yb);
    ctx.lineTo(base.x + wa, ya);
    ctx.closePath();
    ctx.fill();
  }

  // Gallery: railing ring and lamp room.
  const gal = w * 0.72;
  ctx.fillStyle = '#2c343a';
  ctx.fillRect(base.x - gal, y1 - proj.s(0.9), gal * 2, proj.s(1.0));
  const lampY = y1 - proj.s(3.0);
  ctx.fillStyle = '#1b2228';
  ctx.fillRect(base.x - gal * 0.62, lampY, gal * 1.24, proj.s(2.6));
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(base.x - gal * 0.44, lampY + proj.s(0.45), gal * 0.88, proj.s(1.5));

  // Rotating beam: a long soft wedge, half the cycle to each side.
  const dir = Math.sin(t * 0.55);
  const beamLen = proj.s(150);
  const grd = ctx.createLinearGradient(base.x, lampY, base.x + dir * beamLen, lampY - beamLen * 0.18);
  grd.addColorStop(0, 'rgba(255,236,170,0.30)');
  grd.addColorStop(1, 'rgba(255,236,170,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.moveTo(base.x, lampY + proj.s(1.2));
  ctx.lineTo(base.x + dir * beamLen, lampY - beamLen * 0.24);
  ctx.lineTo(base.x + dir * beamLen, lampY - beamLen * 0.10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Cap.
  ctx.fillStyle = '#c8432f';
  ctx.beginPath();
  ctx.moveTo(base.x - gal * 0.66, lampY);
  ctx.lineTo(base.x, lampY - proj.s(2.6));
  ctx.lineTo(base.x + gal * 0.66, lampY);
  ctx.closePath();
  ctx.fill();
  void P;
}
