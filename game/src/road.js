// Road geometry: the sampled centreline turned into asphalt, kerbs, painted lines, the
// start/finish chequer and its gantry. The road is the clearest thing on screen, so it gets a
// dark shoulder, a lit edge, and paint that survives the isometric squash at any distance.

import { PALETTE as P } from './config.js';
import { isoBox, poly, shade } from './environment.js';

function path(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

/** Both edge polylines of a run of samples at a lateral offset. */
function edges(track, proj, from, to, off) {
  const left = [], right = [];
  for (let i = from; i < to; i += 1) {
    const p = track.points[i % track.count];
    left.push(proj.p(p.x + p.nx * off, p.y + p.ny * off, 0));
    right.push(proj.p(p.x - p.nx * off, p.y - p.ny * off, 0));
  }
  return { left, right };
}

/** Quad strip between two lateral offsets over one sample pair. */
function strip(ctx, track, proj, i, offA, offB, fill) {
  const p = track.points[i];
  const q = track.points[(i + 1) % track.count];
  const a0 = proj.p(p.x + p.nx * offA, p.y + p.ny * offA, 0);
  const b0 = proj.p(p.x + p.nx * offB, p.y + p.ny * offB, 0);
  const a1 = proj.p(q.x + q.nx * offA, q.y + q.ny * offA, 0);
  const b1 = proj.p(q.x + q.nx * offB, q.y + q.ny * offB, 0);
  path(ctx, [a0, a1, b1, b0]);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function drawRoad(ctx, track, proj, halfWidth, t, tide = 0) {
  const N = track.count;

  // --- shoulder: a gravel/soil band under the tarmac, wider than the road ---
  for (let i = 0; i < N; i += 1) {
    strip(ctx, track, proj, i, -(halfWidth + 2.1), (halfWidth + 2.1), 'rgba(78,64,46,0.62)');
  }

  // --- asphalt body, one fill for the whole lap so overlaps never band ---
  const body = [];
  for (let i = 0; i <= N; i += 1) {
    const p = track.points[i % N];
    body.push(proj.p(p.x + p.nx * halfWidth, p.y + p.ny * halfWidth, 0));
  }
  for (let i = N; i >= 0; i -= 1) {
    const p = track.points[i % N];
    body.push(proj.p(p.x - p.nx * halfWidth, p.y - p.ny * halfWidth, 0));
  }
  path(ctx, body);
  ctx.fillStyle = P.asphalt;
  ctx.fill();

  // --- wet asphalt: darkens + sheens as the tide rises (LOW = pale dry, HIGH = dark wet) ---
  const wet = Math.max(0, Math.min(1, (tide - 0.15) / 0.75));
  if (wet > 0.02) {
    path(ctx, body);
    ctx.fillStyle = "rgba(47,54,62," + (0.72 * wet).toFixed(3) + ")";
    ctx.fill();
    for (let i = 0; i < N; i += 6) {
      strip(ctx, track, proj, i, -halfWidth * 0.5, -halfWidth * 0.1, "rgba(210,230,240," + (0.10 * wet).toFixed(3) + ")");
      strip(ctx, track, proj, i, halfWidth * 0.1, halfWidth * 0.5, "rgba(210,230,240," + (0.08 * wet).toFixed(3) + ")");
    }
  }

  // --- surface wear: polished wheel tracks (slightly darker) and a lit crown ---
  for (let i = 0; i < N; i += 2) {
    const wob = Math.sin(i * 0.7) * 0.05;
    strip(ctx, track, proj, i, -halfWidth * 0.80 + wob, -halfWidth * 0.34 + wob, 'rgba(96,100,106,0.13)');
    strip(ctx, track, proj, i, halfWidth * 0.34 - wob, halfWidth * 0.80 - wob, 'rgba(96,100,106,0.10)');
    if (i % 6 === 0) strip(ctx, track, proj, i, -halfWidth * 0.26, halfWidth * 0.26, 'rgba(255,255,252,0.10)');
  }

  // --- rubber laid down through the corners ---
  for (let i = 0; i < N; i += 1) {
    const p = track.points[i];
    if (p.curv < 0.006) continue;
    const a = -halfWidth * 0.62;
    strip(ctx, track, proj, i, a - 0.9, a + 0.9, 'rgba(30,33,38,0.07)');
    strip(ctx, track, proj, i, -a - 0.7, -a + 0.7, 'rgba(30,33,38,0.05)');
  }

  // --- tarmac lip: a dark line where the asphalt meets the shoulder ---
  for (const sgn of [1, -1]) {
    for (let i = 0; i < N; i += 1) {
      const p = track.points[i];
      const q = track.points[(i + 1) % N];
      const a0 = proj.p(p.x + p.nx * halfWidth * sgn, p.y + p.ny * halfWidth * sgn, 0);
      const b0 = proj.p(p.x + p.nx * (halfWidth + 0.5) * sgn, p.y + p.ny * (halfWidth + 0.5) * sgn, 0);
      const a1 = proj.p(q.x + q.nx * halfWidth * sgn, q.y + q.ny * halfWidth * sgn, 0);
      const b1 = proj.p(q.x + q.nx * (halfWidth + 0.5) * sgn, q.y + q.ny * (halfWidth + 0.5) * sgn, 0);
      path(ctx, [a0, a1, b1, b0]);
      ctx.fillStyle = 'rgba(18,20,24,0.55)';
      ctx.fill();
    }
  }

  // --- kerbs: 3 m blocks, hard against the tarmac, only where the corner bites ---
  const km = 3.0;
  const totalLen = track.length;
  for (let i = 0; i < N; i += 1) {
    const p = track.points[i];
    if (p.curv < 0.0055) continue;
    const block = Math.floor(p.dist / km) % 2 === 0;
    for (const sgn of [1, -1]) {
      strip(ctx, track, proj, i, halfWidth * sgn, (halfWidth + 1.15) * sgn, block ? P.curbA : P.curbB);
    }
  }
  void totalLen;

  // --- white edge lines, inset 0.55 m ---
  for (const sgn of [1, -1]) {
    for (let i = 0; i < N; i += 1) {
      const a = (halfWidth - 0.95) * sgn;
      const b = (halfWidth - 0.55) * sgn;
      strip(ctx, track, proj, i, a, b, 'rgba(238,242,238,0.90)');
    }
  }

  // --- centre dashes: 3 m painted, 5 m gap, by arc length ---
  for (let i = 0; i < N; i += 1) {
    const p = track.points[i];
    if ((p.dist % 8) > 3) continue;
    strip(ctx, track, proj, i, -0.16, 0.16, 'rgba(244,246,240,0.62)');
  }

  // --- grid box + start/finish chequer at the line ---
  drawStartFinish(ctx, track, proj, halfWidth, t);
}

/** Chequered band, grid slots and the overhead gantry, anchored to track sample 2. */
function drawStartFinish(ctx, track, proj, halfWidth, t) {
  const idx = 2;
  const p = track.points[idx];

  // chequer: 3 rows of 12 cells, each 0.75 m along the track
  const cols = 12, rows = 3, cellU = (halfWidth * 2) / cols, cellD = 0.78;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const u0 = -halfWidth + c * cellU;
      const u1 = u0 + cellU;
      const d0 = r * cellD;
      const d1 = d0 + cellD;
      const q = [
        proj.p(p.x + p.nx * u0 + p.tx * d0, p.y + p.ny * u0 + p.ty * d0, 0),
        proj.p(p.x + p.nx * u1 + p.tx * d0, p.y + p.ny * u1 + p.ty * d0, 0),
        proj.p(p.x + p.nx * u1 + p.tx * d1, p.y + p.ny * u1 + p.ty * d1, 0),
        proj.p(p.x + p.nx * u0 + p.tx * d1, p.y + p.ny * u0 + p.ty * d1, 0),
      ];
      path(ctx, q);
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f4f4ee' : '#20262a';
      ctx.fill();
    }
  }

  // --- gantry: two towers and a beam, built as iso boxes so they hold up from any heading ---
  const span = halfWidth + 1.8;
  const towerH = 7.4;
  const ang = Math.atan2(p.ty, p.tx);

  // shadow of the beam, cast on the tarmac
  const cL = proj.p(p.x + p.nx * span, p.y + p.ny * span, 0);
  const cR = proj.p(p.x - p.nx * span, p.y - p.ny * span, 0);
  ctx.save();
  ctx.globalAlpha = 0.20;
  ctx.fillStyle = '#08151b';
  path(ctx, [
    { x: cL.x + proj.s(1.1), y: cL.y + proj.s(0.5) },
    { x: cR.x + proj.s(1.1), y: cR.y + proj.s(0.5) },
    { x: cR.x + proj.s(2.4), y: cR.y + proj.s(1.6) },
    { x: cL.x + proj.s(2.4), y: cL.y + proj.s(1.6) },
  ]);
  ctx.fill();
  ctx.restore();

  for (const sgn of [1, -1]) {
    isoBox(ctx, proj, p.x + p.nx * span * sgn, p.y + p.ny * span * sgn,
      0.95, 0.95, towerH, ang, '#59636b', { edge: 'rgba(16,22,26,0.4)' });
  }
  // beam across the road (rotated to the normal), carrying the banner
  isoBox(ctx, proj, p.x, p.y, span * 2, 0.8, 1.9, ang + Math.PI / 2, '#1b242a',
    { z0: towerH - 2.0, edge: 'rgba(10,14,18,0.5)' });

  // banner face: a lit panel between the towers, carrying the circuit name
  const bL0 = proj.p(p.x + p.nx * span, p.y + p.ny * span, towerH - 1.9);
  const bL1 = proj.p(p.x + p.nx * span, p.y + p.ny * span, towerH - 0.42);
  const bR0 = proj.p(p.x - p.nx * span, p.y - p.ny * span, towerH - 1.9);
  const bR1 = proj.p(p.x - p.nx * span, p.y - p.ny * span, towerH - 0.42);
  poly(ctx, [bL0, bR0, bR1, bL1], '#f2f4ee', 'rgba(18,24,28,0.55)');

  // Accent stripe: interpolated along the banner quad so it stays glued to the rotated panel.
  // (A screen-space fillRect here used to leave a stray red box floating beside the frame.)
  const lerpP = (a, b, u) => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
  const stripeRow = (u0, u1) => {
    const l0 = lerpP(bL0, bL1, u0), r0 = lerpP(bR0, bR1, u0);
    const l1 = lerpP(bL0, bL1, u1), r1 = lerpP(bR0, bR1, u1);
    poly(ctx, [l0, r0, r1, l1], '#c9482f');
  };
  stripeRow(0.84, 0.93);
  // chequer lip along the bottom edge of the banner
  const segs = 14;
  for (let i = 0; i < segs; i += 1) {
    const u = i / segs;
    const l0 = lerpP(bL0, bL1, 0.02), r0 = lerpP(bR0, bR1, 0.02);
    const l1 = lerpP(bL0, bL1, 0.16), r1 = lerpP(bR0, bR1, 0.16);
    const a0 = lerpP(l0, r0, u), a1 = lerpP(l0, r0, (i + 1) / segs);
    const c0 = lerpP(l1, r1, u), c1 = lerpP(l1, r1, (i + 1) / segs);
    poly(ctx, [a0, a1, c1, c0], i % 2 === 0 ? '#f4f4ee' : '#20262a');
  }

  const bc = proj.p(p.x, p.y, towerH - 1.12);
  ctx.save();
  ctx.fillStyle = '#ffd479';
  ctx.font = `700 ${Math.round(proj.s(0.95))}px "Nimbus Sans Narrow","DejaVu Sans",sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TIDELINE', bc.x, bc.y);
  ctx.restore();

  // timing loop: a lit strip of tarmac under the beam
  ctx.save();
  ctx.globalAlpha = 0.26 + Math.sin(t * 2.4) * 0.06;
  ctx.fillStyle = '#7ff0e4';
  strip(ctx, track, proj, 2, -halfWidth, halfWidth, 'rgba(127,240,228,0.22)');
  ctx.restore();
  void shade;
}

/** Beach shortcut: a sand spur that visibly leaves and rejoins the main route. */
export function drawShortcut(ctx, track, proj, halfWidth, sandZone) {
  const N = track.count;
  let a = 0, b = 0, bestA = Infinity, bestB = Infinity;
  for (let i = 0; i < N; i += 1) {
    const p = track.points[i];
    const da = (p.x - 300) ** 2 + (p.y - 305) ** 2;
    const db = (p.x - 415) ** 2 + (p.y - 300) ** 2;
    if (da < bestA) { bestA = da; a = i; }
    if (db < bestB) { bestB = db; b = i; }
  }
  const ax = track.points[a].x, ay = track.points[a].y;
  const bx = track.points[b].x, by = track.points[b].y;

  const cxp = 358, cyp = 372;
  const steps = 16;
  const mid = [];
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const x = (1 - u) ** 2 * ax + 2 * (1 - u) * u * cxp + u * u * bx;
    const y = (1 - u) ** 2 * ay + 2 * (1 - u) * u * cyp + u * u * by;
    mid.push({ x, y });
  }
  const hw = halfWidth * 0.55;
  const left = [], right = [];
  for (let i = 0; i < mid.length; i += 1) {
    const p = mid[i];
    const q = mid[Math.min(mid.length - 1, i + 1)];
    const r = mid[Math.max(0, i - 1)];
    const tx = q.x - r.x, ty = q.y - r.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len, ny = tx / len;
    left.push(proj.p(p.x + nx * hw, p.y + ny * hw, 0));
    right.push(proj.p(p.x - nx * hw, p.y - ny * hw, 0));
  }
  path(ctx, [...left, ...right.slice().reverse()]);
  ctx.fillStyle = 'rgba(214,180,124,0.96)';
  ctx.fill();
  path(ctx, [...left, ...right.slice().reverse()]);
  ctx.strokeStyle = 'rgba(158,122,70,0.5)';
  ctx.lineWidth = proj.s(0.6);
  ctx.stroke();
  void sandZone;
}

/** Wet band across the flood-prone corner. */
export function drawWetBand(ctx, track, proj, halfWidth, from, to, tide = 0) {
  const N = track.count;
  const start = Math.floor(from * N);
  const end = Math.floor(to * N);
  const wet = Math.max(0, Math.min(1, (tide - 0.15) / 0.75));
  const a = 0.12 + 0.45 * wet;
  for (let i = start; i < end; i += 1) {
    strip(ctx, track, proj, i, -halfWidth, halfWidth, "rgba(26,54,68," + a.toFixed(3) + ")");
  }
  if (wet > 0.45) {
    const fa = (wet - 0.45) * 0.55;
    for (let i = start; i < end; i += 4) {
      const wob = Math.sin(i * 0.9) * 0.35;
      strip(ctx, track, proj, i, -halfWidth * 0.55 + wob, -halfWidth * 0.25 + wob, "rgba(234,250,245," + fa.toFixed(3) + ")");
      strip(ctx, track, proj, i, halfWidth * 0.2 - wob, halfWidth * 0.5 - wob, "rgba(234,250,245," + (fa * 0.7).toFixed(3) + ")");
    }
  }
}
