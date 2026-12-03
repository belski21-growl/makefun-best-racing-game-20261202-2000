// Terrain: sea, cliff shelf, beach and the grassy headland — generated FROM the track, so the
// waterline always sits a short walk from the racing line no matter where the camera looks.
//
// The land is a ring: open sea outside the loop, the island infield inside it. Both margins are
// in metres, kept narrow enough that the ocean reads as a coast and never as empty background.

import { PALETTE as P, clamp, rand } from './config.js';

export function buildCoast(track) {
  const step = 2;
  const outer = [];
  const inner = [];
  const N = track.count;
  for (let i = 0; i < N; i += step) {
    const p = track.points[i];
    const u = i / N;
    const curv = Math.max(p.curv, 1e-5);
    // Sea side margin: tight against the tarmac on headlands, a small bay where it opens up.
    const bay = 20 + Math.sin(u * Math.PI * 6.0 + 1.1) * 7 + Math.sin(u * Math.PI * 13 + 0.4) * 4;
    const mOut = clamp(bay, 11, 40);
    // Land side: a narrow sand verge, then the grass infield.
    const mIn = clamp(13 + Math.sin(u * Math.PI * 5 + 2.3) * 5, 9, 0.45 / curv);
    outer.push({ x: p.x + p.nx * mOut, y: p.y + p.ny * mOut });
    inner.push({ x: p.x - p.nx * mIn, y: p.y - p.ny * mIn });
  }
  return { outer, inner };
}

function coastPath(ctx, proj, coast) {
  ctx.beginPath();
  const o = coast.outer;
  for (let i = 0; i < o.length; i += 1) {
    const q = proj.p(o[i].x, o[i].y, 0);
    if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
  }
  ctx.closePath();
}

function landPath(ctx, proj, coast) {
  ctx.beginPath();
  const o = coast.outer, n = coast.inner;
  for (let i = 0; i < o.length; i += 1) {
    const q = proj.p(o[i].x, o[i].y, 0);
    if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
  }
  for (let i = n.length - 1; i >= 0; i -= 1) {
    const q = proj.p(n[i].x, n[i].y, 0);
    ctx.lineTo(q.x, q.y);
  }
  ctx.closePath();
}

export function drawTerrain(ctx, proj, view, coast, tide, t) {
  // Deep water. A flat base plus a soft radial lift keeps the sea from banding across the frame.
  ctx.fillStyle = '#082b3d';
  ctx.fillRect(0, 0, view.w, view.h);
  const shine = ctx.createRadialGradient(view.w * 0.18, view.h * 0.1, view.h * 0.05, view.w * 0.18, view.h * 0.1, view.h * 1.25);
  shine.addColorStop(0, 'rgba(34,104,126,0.55)');
  shine.addColorStop(0.5, 'rgba(16,66,88,0.18)');
  shine.addColorStop(1, 'rgba(4,20,30,0.30)');
  ctx.fillStyle = shine;
  ctx.fillRect(0, 0, view.w, view.h);

  // Shallow shelf: the same outline stroked with falling widths, water getting lighter.
  coastPath(ctx, proj, coast);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const bands = [
    { w: 96, col: '#0b4152' },
    { w: 60, col: '#10596a' },
    { w: 34, col: '#1a7d88' },
    { w: 16, col: '#2fa39e' },
    { w: 7, col: '#55c4b4' },
  ];
  for (const b of bands) {
    ctx.lineWidth = proj.s(b.w);
    ctx.strokeStyle = b.col;
    ctx.stroke();
  }

  // Swell lines out at sea: long, slow, low-contrast so they never fight the road.
  ctx.save();
  ctx.strokeStyle = '#d8fff6';
  for (let i = 0; i < 90; i += 1) {
    const wx = -260 + ((i * 149) % 1120);
    const wy = -180 + ((i * 271) % 1080);
    const ph = t * 0.55 + i * 1.7;
    const a = proj.p(wx + Math.sin(ph) * 9, wy + Math.cos(ph * 0.6) * 6, 0);
    ctx.globalAlpha = 0.06 + 0.05 * Math.sin(ph * 1.3);
    ctx.lineWidth = Math.max(1, proj.s(0.55));
    ctx.beginPath();
    ctx.moveTo(a.x - proj.s(3.2), a.y);
    ctx.quadraticCurveTo(a.x, a.y - proj.s(1.0), a.x + proj.s(3.2), a.y);
    ctx.stroke();
  }
  ctx.restore();

  // Cliff shelf: a dark rock band under the sand lip, so the island has real elevation.
  ctx.save();
  coastPath(ctx, proj, coast);
  ctx.strokeStyle = '#3d3730';
  ctx.lineWidth = proj.s(7.5);
  ctx.stroke();
  ctx.strokeStyle = '#5b5146';
  ctx.lineWidth = proj.s(4.2);
  ctx.stroke();
  ctx.restore();

  // Sand, then grass inset from the sand's inner edge.
  landPath(ctx, proj, coast);
  ctx.fillStyle = P.sand;
  ctx.fill();

  // beach shading: a wet band along the waterline, a dry crest just behind it
  coastPath(ctx, proj, coast);
  ctx.save();
  ctx.strokeStyle = 'rgba(190,160,112,0.55)';
  ctx.lineWidth = proj.s(3.2);
  ctx.stroke();
  ctx.restore();

  infieldPath(ctx, proj, coast);
  ctx.fillStyle = P.grass;
  ctx.fill();

  // Grass tonal variation: broad patches of sunlit and shaded turf so the infield never reads as
  // one flat green card. Deterministic, drawn inside the infield clip.
  ctx.save();
  infieldPath(ctx, proj, coast);
  ctx.clip();
  for (let i = 0; i < 26; i += 1) {
    const t0 = i / 26;
    const idx = Math.floor(rand(i * 3.7) * coast.inner.length);
    const n0 = coast.inner[idx];
    const o0 = coast.outer[idx];
    const k = 0.18 + rand(i * 5.3) * 0.62;
    const x = n0.x + (o0.x - n0.x) * k;
    const y = n0.y + (o0.y - n0.y) * k;
    const q = proj.p(x, y, 0.5);
    const r = proj.s(9 + rand(i * 7.1) * 26);
    ctx.globalAlpha = 0.16 + rand(i * 2.9) * 0.16;
    ctx.fillStyle = i % 3 === 0 ? P.grassDark : (i % 3 === 1 ? '#4a8a5c' : '#2c5c3e');
    ctx.beginPath();
    ctx.ellipse(q.x, q.y, r, r * 0.42, rand(i * 1.7) * 3.1, 0, 6.2832);
    ctx.fill();
    void t0;
  }
  ctx.restore();

  // soft grass/sand transition
  infieldPath(ctx, proj, coast);
  ctx.save();
  ctx.strokeStyle = 'rgba(120,146,96,0.55)';
  ctx.lineWidth = proj.s(3.4);
  ctx.stroke();
  ctx.restore();

  // WHITE BEACH (ronde 5): a clean white sand strip along the waterline, so the sand
  // touching the sea reads as white beach, not green grass. Plus small sand grains.
  // NOTE: coast names are inverted (proven numerically: +nx points at the island centre,
  // -nx is the sea), so the true waterline is coast.inner; the strip runs from it
  // toward coast.outer (land). The first version used coast.outer and landed in the
  // middle of the grass, invisible at the beach.
  {
    const stripW = 4.5;
    const o = coast.inner, n = coast.outer;
    const inEdge = [];
    for (let i = 0; i < o.length; i += 1) {
      const dx = n[i].x - o[i].x, dy = n[i].y - o[i].y;
      const len = Math.hypot(dx, dy) || 1;
      inEdge.push({ x: o[i].x + (dx / len) * stripW, y: o[i].y + (dy / len) * stripW });
    }
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < o.length; i += 1) {
      const q = proj.p(o[i].x, o[i].y, 0.05);
      if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
    }
    for (let i = inEdge.length - 1; i >= 0; i -= 1) {
      const q = proj.p(inEdge[i].x, inEdge[i].y, 0.05);
      ctx.lineTo(q.x, q.y);
    }
    ctx.closePath();
    ctx.fillStyle = '#f7f2e4';
    ctx.fill();
    // soft tan edge where white sand meets the older sand behind it
    ctx.beginPath();
    for (let i = 0; i < inEdge.length; i += 1) {
      const q = proj.p(inEdge[i].x, inEdge[i].y, 0.05);
      if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(190,165,120,0.55)';
    ctx.lineWidth = proj.s(0.8);
    ctx.stroke();
    // sand grains: tiny speckles on the white strip so it reads as sand, not paint
    for (let i = 0; i < 260; i += 1) {
      const idx = Math.floor(rand(i * 3.1) * o.length);
      const k = rand(i * 7.7) * stripW;
      const dx = n[idx].x - o[idx].x, dy = n[idx].y - o[idx].y;
      const len = Math.hypot(dx, dy) || 1;
      const x = o[idx].x + (dx / len) * k + (rand(i * 5.3) - 0.5) * 1.6;
      const y = o[idx].y + (dy / len) * k + (rand(i * 9.1) - 0.5) * 1.6;
      const q = proj.p(x, y, 0.1);
      const tone = rand(i * 1.3);
      ctx.fillStyle = tone > 0.62 ? 'rgba(198,170,120,0.6)' : (tone > 0.3 ? 'rgba(255,255,255,0.75)' : 'rgba(150,130,95,0.55)');
      const r = proj.s(0.22 + rand(i * 2.9) * 0.5);
      ctx.beginPath();
      ctx.ellipse(q.x, q.y, r, r * 0.6, rand(i * 4.7) * 3.1, 0, 6.2832);
      ctx.fill();
    }
    ctx.restore();
  }

  // Hillside contours inside the infield.
  ctx.save();
  ctx.strokeStyle = '#27543a';
  for (let k = 1; k <= 3; k += 1) {
    ctx.globalAlpha = 0.16 - k * 0.02;
    ctx.lineWidth = Math.max(1, proj.s(0.8));
    innerRing(ctx, proj, coast, 8 + k * 18);
    ctx.stroke();
  }
  ctx.restore();

  // Foam on the waterline, breathing with the tide.
  const lift = (1 - tide) * 2.2 + Math.sin(t * 1.3) * 0.5;
  coastPath(ctx, proj, coast);
  ctx.save();
  ctx.strokeStyle = P.foam;
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = proj.s(1.1 + lift * 0.35);
  ctx.stroke();
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = proj.s(6.5 + lift);
  ctx.stroke();
  ctx.restore();

  // Surf: rolling white breakers parallel to the shoreline, spaced by arc length and drifting
  // slowly shoreward. This is the strongest single cue that the sea is moving, not painted on.
  ctx.save();
  const o = coast.outer;
  for (let band = 0; band < 4; band += 1) {
    const off = 5 + band * 6.5 + Math.sin(t * 0.7 + band) * 2.4;
    const phase = (t * 0.35 + band * 0.25) % 1;
    ctx.strokeStyle = P.foam;
    ctx.globalAlpha = 0.30 * (1 - phase) * (1 - band * 0.18);
    ctx.lineWidth = proj.s(1.6 + band * 0.5);
    ctx.beginPath();
    for (let i = 0; i < o.length; i += 1) {
      const a = o[i];
      const b = coast.inner[i];
      const dx = a.x - b.x, dy = a.y - b.y;
      const len = Math.hypot(dx, dy) || 1;
      const k = 1 + (off / len) + (1 - phase) * 0.06;
      const q = proj.p(a.x + dx * k, a.y + dy * k, 0);
      if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Spray where the swell hits the rocks: small, low, and only right at the waterline.
  ctx.save();
  ctx.fillStyle = 'rgba(232,252,250,0.5)';
  for (let i = 0; i < 18; i += 1) {
    const o = coast.outer;
    const idx = Math.floor(rand(i * 4.7) * o.length);
    const ph = t * 0.9 + i * 2.1;
    const k = 0.5 + 0.5 * Math.sin(ph);
    const q = proj.p(o[idx].x + Math.sin(ph) * 1.2, o[idx].y + Math.cos(ph) * 0.9, 0);
    ctx.globalAlpha = 0.06 + k * 0.12;
    ctx.beginPath();
    ctx.ellipse(q.x, q.y, proj.s(0.9 + k * 1.1), proj.s(0.45 + k * 0.4), 0.5, 0, 6.2832);
    ctx.fill();
  }
  ctx.restore();
}

function infieldPath(ctx, proj, coast) {
  ctx.beginPath();
  const n = coast.inner;
  for (let i = 0; i < n.length; i += 1) {
    const q = proj.p(n[i].x, n[i].y, 0.4);
    if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
  }
  ctx.closePath();
}

function innerRing(ctx, proj, coast, m) {
  const n = coast.inner;
  let cx = 0, cy = 0;
  for (const p of n) { cx += p.x; cy += p.y; }
  cx /= n.length; cy /= n.length;

  ctx.beginPath();
  for (let i = 0; i < n.length; i += 1) {
    const dx = cx - n[i].x, dy = cy - n[i].y;
    const len = Math.hypot(dx, dy) || 1;
    const q = proj.p(n[i].x + (dx / len) * m, n[i].y + (dy / len) * m, 1.2);
    if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
  }
  ctx.closePath();
}

/** Deterministic ground speckle: dune grass, dry patches, small stones. */
export function drawGroundDetail(ctx, proj, coast, t) {
  ctx.save();
  for (let i = 0; i < 300; i += 1) {
    const u = rand(i * 3.3);
    const idx = Math.floor(u * coast.inner.length);
    const a = coast.outer[idx], b = coast.inner[idx];
    const k = 0.12 + rand(i * 7.1) * 0.8;
    const x = a.x + (b.x - a.x) * k;
    const y = a.y + (b.y - a.y) * k;
    const q = proj.p(x, y, 0.6);
    ctx.fillStyle = rand(i * 1.9) > 0.55 ? 'rgba(228,214,166,0.13)' : 'rgba(20,60,40,0.16)';
    const r = proj.s(1.4 + rand(i * 5.7) * 3.0);
    ctx.beginPath();
    ctx.ellipse(q.x, q.y, r, r * 0.5, 0, 0, 6.2832);
    ctx.fill();
  }
  ctx.restore();
  void t;
}
