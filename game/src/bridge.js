// Zone C — Coastal Bridge. A real channel is cut across the headland and the track crosses it
// on a raised deck, so the land is deliberately split by water and the crossing is visible.
//
// Two passes, because the scene is painted back-to-front:
//   drawBridgeWater() — the inlet itself, before the road is laid down
//   drawBridgeDeck()  — parapets, railings, piers and the deck shadow, after the road
//
// Everything is keyed to the track samples so the deck always follows the tarmac exactly and
// can never drift off the racing line.

import { PALETTE as P } from './config.js';

/** Span of the lap that is the bridge, as a fraction of track length. */
export const BRIDGE = { from: 0.445, to: 0.575, channels: 2 };

function sampleAt(track, frac) {
  const i = Math.floor(frac * track.count) % track.count;
  return track.points[i];
}

/**
 * The water beneath the deck: a channel running across the road at each end of the span, plus a
 * wide basin in the middle, so the bridge clearly spans open water rather than a painted stripe.
 */
export function drawBridgeWater(ctx, proj, track, halfWidth, t, tide = 0) {
  const a = sampleAt(track, BRIDGE.from);
  const b = sampleAt(track, BRIDGE.to);
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  // channel axis: perpendicular to the track at the middle of the span
  const m = sampleAt(track, (BRIDGE.from + BRIDGE.to) / 2);
  const cxp = -m.ty, cyp = m.tx;          // cross-track direction
  const along = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const reach = halfWidth + 46;
  const surge = Math.max(0, Math.min(1, (tide - 0.15) / 0.75));

  // --- basin: a rounded channel crossing under the deck, wider than the road ---
  const basin = [];
  const steps = 22;
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const bulge = Math.sin(u * Math.PI);
    const w = halfWidth + 5.5 + bulge * 13;
    const px = mx + cxp * reach * (u * 2 - 1) + m.tx * (w * 0.42);
    const py = my + cyp * reach * (u * 2 - 1) + m.ty * (w * 0.42);
    basin.push({ x: px, y: py });
  }
  for (let i = steps; i >= 0; i -= 1) {
    const u = i / steps;
    const bulge = Math.sin(u * Math.PI);
    const w = halfWidth + 5.5 + bulge * 13;
    const px = mx + cxp * reach * (u * 2 - 1) - m.tx * (w * 0.42);
    const py = my + cyp * reach * (u * 2 - 1) - m.ty * (w * 0.42);
    basin.push({ x: px, y: py });
  }

  const screen = basin.map((q) => proj.p(q.x, q.y, 0.15));
  path(ctx, screen);
  ctx.fillStyle = '#0d4256';
  ctx.fill();
  ctx.save();
  path(ctx, screen);
  ctx.clip();
  // depth gradient inside the channel
  const g = ctx.createLinearGradient(screen[0].x, screen[0].y, screen[screen.length - 1].x, screen[screen.length - 1].y);
  g.addColorStop(0, 'rgba(10,62,80,0.85)');
  g.addColorStop(0.5, 'rgba(24,120,132,0.55)');
  g.addColorStop(1, 'rgba(10,62,80,0.85)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4096, 4096);
  // ripples
  ctx.strokeStyle = "rgba(214,251,244," + (0.30 + surge * 0.35).toFixed(2) + ")";
  ctx.lineWidth = 1 + surge;
  const nRip = 9 + Math.round(surge * 12);
  for (let k = 0; k < nRip; k += 1) {
    const u = k / nRip;
    const ph = t * 0.8 + k * 0.9;
    const amp = 6 + surge * 8;
    const p0 = proj.p(mx + cxp * reach * (u * 2 - 1) + m.tx * Math.sin(ph) * amp,
      my + cyp * reach * (u * 2 - 1) + m.ty * Math.sin(ph) * amp, 0.15);
    const p1 = proj.p(mx + cxp * reach * (u * 2 - 1) + m.tx * (Math.sin(ph) * amp + 7 + surge * 6),
      my + cyp * reach * (u * 2 - 1) + m.ty * (Math.sin(ph) * amp + 7 + surge * 6), 0.15);
    ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
  }
  ctx.restore();

  // bright foam rim where the water meets the land
  ctx.save();
  path(ctx, screen);
  ctx.strokeStyle = P.foam;
  ctx.globalAlpha = 0.55 + surge * 0.35;
  ctx.lineWidth = Math.max(1, proj.s(0.8 + surge * 1.6));
  ctx.stroke();
  ctx.restore();

  // whitecaps: natural breaking foam across the basin when the tide surges. Each crest
  // is a soft wide under-stroke plus a broken bright dash, ending in a soft foam puff,
  // so the foam reads as water, not hard white geometry.
  if (surge > 0.15) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, (surge - 0.15) * 1.2 + 0.35);
    ctx.lineCap = 'round';
    for (let k = 0; k < 12; k += 1) {
      const u = (k + 0.5) / 12;
      const ph = t * 1.4 + k * 2.1;
      const cx = mx + cxp * reach * (u * 2 - 1) * 0.7 + m.tx * Math.sin(ph) * 9;
      const cy = my + cyp * reach * (u * 2 - 1) * 0.7 + m.ty * Math.sin(ph) * 9;
      const c0 = proj.p(cx - 10, cy, 0.15);
      const c1 = proj.p(cx + 10, cy, 0.15);
      const midX = (c0.x + c1.x) / 2, midY = c0.y - proj.s(3.2);
      const wob = 0.7 + 0.5 * Math.abs(Math.sin(ph));
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = Math.max(3, proj.s(1.7 * wob));
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.quadraticCurveTo(midX, midY, c1.x, c1.y); ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.5, proj.s(0.75 * wob));
      ctx.setLineDash([proj.s(5 + wob * 3), proj.s(2.5)]);
      ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.quadraticCurveTo(midX, midY, c1.x, c1.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(c1.x, c1.y - proj.s(1.0), Math.max(2, proj.s(1.0 + 0.3 * wob)), 0, 6.2832); ctx.fill();
    }
    ctx.fillStyle = "#ffffff";
    for (let k = 0; k < 16; k += 1) {
      const u = (k + 0.5) / 16;
      const ph = t * 1.1 + k * 1.7;
      const cx = mx + cxp * reach * (u * 2 - 1) * 0.8 + m.tx * Math.sin(ph) * 12;
      const cy = my + cyp * reach * (u * 2 - 1) * 0.8 + m.ty * Math.sin(ph) * 12;
      const c0 = proj.p(cx, cy, 0.15);
      ctx.beginPath(); ctx.arc(c0.x, c0.y, Math.max(2.5, proj.s(1.1)), 0, 6.2832); ctx.fill();
    }
    ctx.restore();
  }

  void along;
}

/**
 * The deck: concrete parapet walls on both edges, a steel railing above them, a support pier at
 * each end of the span, and a shadow thrown down into the water.
 */
export function drawBridgeDeck(ctx, proj, track, halfWidth, t) {
  const N = track.count;
  const i0 = Math.floor(BRIDGE.from * N);
  const i1 = Math.ceil(BRIDGE.to * N);
  const deckTop = 0.75;        // deck sits 0.75 m proud of the water plane
  const railH = 1.05;

  // --- underside shadow on the water, so the deck reads as elevated ---
  ctx.save();
  ctx.globalAlpha = 0.30;
  ctx.fillStyle = '#04141c';
  for (let i = i0; i < i1; i += 1) {
    const p = track.points[i % N];
    const q = track.points[(i + 1) % N];
    const off = halfWidth + 2.4;
    path(ctx, [
      proj.p(p.x + p.nx * off, p.y + p.ny * off, 0.1),
      proj.p(q.x + q.nx * off, q.y + q.ny * off, 0.1),
      proj.p(q.x - q.nx * off, q.y - q.ny * off, 0.1),
      proj.p(p.x - p.nx * off, p.y - p.ny * off, 0.1),
    ]);
    ctx.fill();
  }
  ctx.restore();

  // --- parapets: a raised kerb wall on each edge, light concrete with a dark cap ---
  for (const sgn of [1, -1]) {
    for (let i = i0; i < i1; i += 1) {
      const p = track.points[i % N];
      const q = track.points[(i + 1) % N];
      const a0 = halfWidth * sgn;
      const a1 = (halfWidth + 1.0) * sgn;
      // outer wall face
      path(ctx, [
        proj.p(p.x + p.nx * a0, p.y + p.ny * a0, deckTop),
        proj.p(q.x + q.nx * a0, q.y + q.ny * a0, deckTop),
        proj.p(q.x + q.nx * a0, q.y + q.ny * a0, 0),
        proj.p(p.x + p.nx * a0, p.y + p.ny * a0, 0),
      ]);
      ctx.fillStyle = sgn > 0 ? '#c9c4b6' : '#a9a496';
      ctx.fill();
      // cap
      path(ctx, [
        proj.p(p.x + p.nx * a0, p.y + p.ny * a0, deckTop),
        proj.p(q.x + q.nx * a0, q.y + q.ny * a0, deckTop),
        proj.p(q.x + q.nx * a1, q.y + q.ny * a1, deckTop),
        proj.p(p.x + p.nx * a1, p.y + p.ny * a1, deckTop),
      ]);
      ctx.fillStyle = '#8d887a';
      ctx.fill();
    }
  }

  // --- steel railing above the parapet: posts every 4 m, two rails ---
  for (const sgn of [1, -1]) {
    ctx.strokeStyle = 'rgba(232,238,238,0.85)';
    for (let i = i0; i < i1; i += 1) {
      const p = track.points[i % N];
      const q = track.points[(i + 1) % N];
      const off = (halfWidth + 0.5) * sgn;
      for (const z of [deckTop + railH * 0.55, deckTop + railH]) {
        const a = proj.p(p.x + p.nx * off, p.y + p.ny * off, z);
        const b = proj.p(q.x + q.nx * off, q.y + q.ny * off, z);
        ctx.lineWidth = Math.max(1, proj.s(0.14));
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      if (i % 5 === 0) {
        const a = proj.p(p.x + p.nx * off, p.y + p.ny * off, deckTop);
        const b = proj.p(p.x + p.nx * off, p.y + p.ny * off, deckTop + railH);
        ctx.lineWidth = Math.max(1, proj.s(0.2));
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
  }

  // --- piers at both ends of the span ---
  for (const frac of [BRIDGE.from + 0.006, BRIDGE.to - 0.006]) {
    const p = sampleAt(track, frac);
    for (const sgn of [1, -1]) {
      const x = p.x + p.nx * (halfWidth - 0.6) * sgn;
      const y = p.y + p.ny * (halfWidth - 0.6) * sgn;
      const base = proj.p(x, y, 0);
      const cap = proj.p(x, y, deckTop);
      const w = proj.s(0.85);
      ctx.fillStyle = '#8f897b';
      ctx.fillRect(base.x - w, cap.y, w * 2, base.y - cap.y);
      ctx.fillStyle = '#b7b1a2';
      ctx.fillRect(base.x - w, cap.y, w * 0.8, base.y - cap.y);
    }
  }

  // --- sign board on the bridge portal at the entry ---
  const e = sampleAt(track, BRIDGE.from + 0.004);
  const sx = e.x + e.nx * (halfWidth + 1.1);
  const sy = e.y + e.ny * (halfWidth + 1.1);
  const bot = proj.p(sx, sy, deckTop + 1.4);
  const top = proj.p(sx, sy, deckTop + 3.4);
  ctx.strokeStyle = '#c8cfd2';
  ctx.lineWidth = Math.max(1, proj.s(0.16));
  ctx.beginPath(); ctx.moveTo(bot.x, bot.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  const bw = proj.s(1.5), bh = proj.s(0.95);
  ctx.fillStyle = '#134b5c';
  ctx.fillRect(top.x - bw / 2, top.y - bh, bw, bh);
  ctx.fillStyle = '#8ff0e6';
  ctx.font = `${Math.max(5, Math.round(proj.s(0.34)))}px "Nimbus Sans Narrow","DejaVu Sans",sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BRIDGE', top.x, top.y - bh * 0.5);
  void t;
}

function path(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}
