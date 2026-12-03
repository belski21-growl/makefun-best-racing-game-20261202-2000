// Trackside objects, drawn as small isometric volumes rather than flat stamps: every prop sits
// on a cast contact shadow and shades against one fixed sun, so the coastline reads as a solid
// place instead of a sticker sheet. All positions arrive in world metres; nothing here knows
// about the camera.

import { PALETTE as P, rand } from './config.js';

const LIGHT = { x: -0.55, y: -0.42, z: 0.72 };

export function shade(hex, n) {
  const d = Math.max(0, n.x * LIGHT.x + n.y * LIGHT.y + n.z * LIGHT.z);
  const k = 0.52 + d * 0.62;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const c = (v) => Math.min(255, Math.round(v * k));
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}

export function poly(ctx, pts, fill, stroke) {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
}

/** Soft contact shadow: a flat ellipse kicked away from the sun. */
export function groundShadow(ctx, proj, x, y, rx, ryStep, rot, alpha) {
  const c = proj.p(x + rx * 0.30, y + rx * 0.22, 0);
  ctx.save();
  ctx.globalAlpha = alpha === undefined ? 0.30 : alpha;
  ctx.fillStyle = '#07171d';
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, proj.s(rx), proj.s(rx * ryStep), rot || 0.5, 0, 6.2832);
  ctx.fill();
  ctx.restore();
}

/** Rotated vertical box. Returns the projected top-face centre. */
export function isoBox(ctx, proj, x, y, w, d, h, rot, baseHex, opts) {
  const o = opts || {};
  const c = Math.cos(rot), s = Math.sin(rot);
  const hx = w / 2, hy = d / 2, z0 = o.z0 || 0;
  const corner = (lx, ly) => ({ x: x + lx * c - ly * s, y: y + lx * s + ly * c });
  const g = [corner(-hx, -hy), corner(hx, -hy), corner(hx, hy), corner(-hx, hy)];

  const normals = [
    { n: { x: -s, y: c, z: 0 }, a: 3, b: 0 },
    { n: { x: c, y: s, z: 0 }, a: 1, b: 2 },
    { n: { x: s, y: -c, z: 0 }, a: 2, b: 3 },
    { n: { x: -c, y: -s, z: 0 }, a: 0, b: 1 },
  ];
  const faces = [];
  for (const f of normals) {
    if (f.n.x + f.n.y <= 0.02) continue;
    const p0 = g[f.a], p1 = g[f.b];
    faces.push({
      pts: [proj.p(p0.x, p0.y, z0), proj.p(p1.x, p1.y, z0), proj.p(p1.x, p1.y, z0 + h), proj.p(p0.x, p0.y, z0 + h)],
      depth: p0.x + p1.x + p0.y + p1.y,
      fill: shade(baseHex, f.n),
    });
  }
  faces.sort((A, B) => A.depth - B.depth);
  for (const f of faces) poly(ctx, f.pts, f.fill, o.edge);

  const top = g.map((q) => proj.p(q.x, q.y, z0 + h));
  poly(ctx, top, o.topHex || shade(baseHex, { x: 0, y: 0, z: 1 }), o.edge);
  const ct = proj.p(x, y, z0 + h);
  return { cx: ct.x, cy: ct.y, top: g, h, z0 };
}

export function drawPalm(ctx, proj, palm, t) {
  const sway = Math.sin(t * 1.1 + palm.phase) * 0.10;
  const h = palm.h;
  const lean = palm.lean + sway * 0.5;
  const base = proj.p(palm.x, palm.y, 0);
  const topW = { x: palm.x + lean * h * 0.55, y: palm.y + lean * h * 0.22 };
  const top = proj.p(topW.x, topW.y, h);

  groundShadow(ctx, proj, palm.x, palm.y, h * 0.17, 0.34, 0.6, 0.26);

  // trunk: stacked segments, so it tapers and bends instead of being one stick
  const segs = 5;
  let prev = base;
  for (let i = 1; i <= segs; i += 1) {
    const u1 = i / segs;
    const x = palm.x + lean * h * 0.55 * (u1 * u1 * 0.6 + u1 * 0.4);
    const y = palm.y + lean * h * 0.22 * (u1 * u1 * 0.6 + u1 * 0.4);
    const q = proj.p(x, y, h * u1);
    ctx.strokeStyle = i % 2 ? '#6d5741' : '#7d674e';
    ctx.lineWidth = Math.max(1.2, proj.s(0.46 * (1 - ((i - 1) / segs) * 0.45)));
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
    prev = q;
  }

  const len = proj.s(h * 0.24 + 0.9);
  const fronds = 8;
  for (let i = 0; i < fronds; i += 1) {
    const a = (i / fronds) * 6.2832 + palm.phase * 0.25 + sway;
    const droop = 0.55 + 0.5 * Math.abs(Math.cos(a));
    const dx = Math.cos(a) * len * 1.15;
    const dy = Math.sin(a) * len * 0.46 - len * 0.12;
    ctx.strokeStyle = i % 2 ? '#2c6642' : '#3f8454';
    ctx.lineWidth = Math.max(1.4, proj.s(0.5));
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.quadraticCurveTo(top.x + dx * 0.55, top.y + dy * 0.35 - len * 0.30, top.x + dx, top.y + dy * 0.5 + len * droop * 0.5);
    ctx.stroke();
  }
  ctx.fillStyle = '#2f6a44';
  ctx.beginPath();
  ctx.arc(top.x, top.y, Math.max(1.4, proj.s(0.55)), 0, 6.2832);
  ctx.fill();
  ctx.fillStyle = '#8a6b3f';
  ctx.beginPath();
  ctx.arc(top.x + proj.s(0.3), top.y + proj.s(0.2), Math.max(1, proj.s(0.26)), 0, 6.2832);
  ctx.fill();
}

export function drawHouse(ctx, proj, ho) {
  const wall = ho.roof === 'coral' ? '#efdfc6' : '#ddcbb4';
  groundShadow(ctx, proj, ho.x, ho.y, ho.w * 0.62, 0.5, ho.rot, 0.28);
  const box = isoBox(ctx, proj, ho.x, ho.y, ho.w, ho.d, ho.h, ho.rot, wall, { edge: 'rgba(46,34,22,0.25)' });
  const c = Math.cos(ho.rot), s = Math.sin(ho.rot);
  const ridge = ho.h + ho.h * 0.44;
  const half = ho.d * 0.54;
  const a = { x: ho.x + (ho.w / 2) * c, y: ho.y + (ho.w / 2) * s };
  const b = { x: ho.x - (ho.w / 2) * c, y: ho.y - (ho.w / 2) * s };
  const roofHex = ho.roof === 'coral' ? '#c9573f' : '#78838f';
  const p0 = proj.p(b.x, b.y, ridge), p1 = proj.p(a.x, a.y, ridge);
  const p2 = proj.p(a.x - s * half, a.y + c * half, ho.h);
  const p3 = proj.p(b.x - s * half, b.y + c * half, ho.h);
  poly(ctx, [p0, p1, p2, p3], shade(roofHex, { x: -0.35, y: 0.25, z: 0.7 }));
  const q2 = proj.p(a.x + s * half, a.y - c * half, ho.h);
  const q3 = proj.p(b.x + s * half, b.y - c * half, ho.h);
  poly(ctx, [p0, p1, q2, q3], shade(roofHex, { x: 0.45, y: -0.15, z: 0.55 }));
  ctx.strokeStyle = 'rgba(255,236,200,0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p0.x, p0.y); ctx.stroke();

  ctx.fillStyle = 'rgba(255,216,150,0.92)';
  const ww = Math.max(2, proj.s(ho.w * 0.13));
  const wh = Math.max(2, proj.s(ho.h * 0.22));
  for (let i = 0; i < 3; i += 1) {
    ctx.fillRect(box.cx + (i - 1) * proj.s(ho.w * 0.30), box.cy - proj.s(ho.h * 0.55), ww, wh);
  }
  const chx = a.x - s * half * 0.4, chy = a.y + c * half * 0.4;
  isoBox(ctx, proj, chx, chy, 0.9, 0.9, ridge + 0.7, ho.rot, '#b7745c', {});
}

export function drawRock(ctx, proj, rk) {
  const c = proj.p(rk.x, rk.y, 0);
  const w = proj.s(rk.r);
  const h = proj.s(rk.r * 0.72);
  groundShadow(ctx, proj, rk.x, rk.y, rk.r * 1.1, 0.45, 0.7, 0.22);
  const tone = rk.tone > 0.5 ? '#7b766d' : '#615d56';
  poly(ctx, [
    { x: c.x - w, y: c.y }, { x: c.x - w * 0.28, y: c.y - h },
    { x: c.x + w * 0.52, y: c.y - h * 0.84 }, { x: c.x + w, y: c.y - h * 0.08 },
  ], shade(tone, { x: -0.6, y: -0.3, z: 0.6 }));
  poly(ctx, [
    { x: c.x - w, y: c.y }, { x: c.x + w, y: c.y - h * 0.08 },
    { x: c.x + w * 0.6, y: c.y + h * 0.32 }, { x: c.x - w * 0.66, y: c.y + h * 0.2 },
  ], shade(tone, { x: 0.2, y: 0.7, z: 0.2 }));
  poly(ctx, [
    { x: c.x - w * 0.28, y: c.y - h }, { x: c.x + w * 0.52, y: c.y - h * 0.84 },
    { x: c.x + w * 0.30, y: c.y - h * 0.42 }, { x: c.x - w * 0.42, y: c.y - h * 0.5 },
  ], shade(tone, { x: 0, y: 0, z: 1 }));
}

export function drawBush(ctx, proj, b) {
  const c = proj.p(b.x, b.y, 0);
  const w = proj.s(b.r);
  groundShadow(ctx, proj, b.x, b.y, b.r * 0.95, 0.4, 0.6, 0.20);
  ctx.fillStyle = b.tone > 0.5 ? '#356b46' : '#2b5839';
  ctx.beginPath();
  ctx.ellipse(c.x, c.y - w * 0.46, w, w * 0.62, 0, 0, 6.2832);
  ctx.fill();
  ctx.fillStyle = 'rgba(138,210,158,0.20)';
  ctx.beginPath();
  ctx.ellipse(c.x - w * 0.26, c.y - w * 0.72, w * 0.48, w * 0.26, 0, 0, 6.2832);
  ctx.fill();
}

export function drawBanner(ctx, proj, bn) {
  const c = proj.p(bn.x, bn.y, 0);
  const top = proj.p(bn.x, bn.y, 3.4);
  const hw = proj.s(2.9);
  const hues = [['#12757c', '#7de0da'], ['#b23c28', '#ff9a78'], ['#27405f', '#7fabdf']][bn.hue];
  groundShadow(ctx, proj, bn.x, bn.y, 1.6, 0.42, 0.5, 0.22);
  ctx.strokeStyle = 'rgba(214,222,226,0.9)';
  ctx.lineWidth = Math.max(1.2, proj.s(0.2));
  ctx.beginPath(); ctx.moveTo(c.x - hw * 0.9, c.y); ctx.lineTo(c.x - hw * 0.9, top.y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(c.x + hw * 0.9, c.y); ctx.lineTo(c.x + hw * 0.9, top.y); ctx.stroke();
  const y0 = top.y + proj.s(0.2), y1 = top.y + proj.s(1.55);
  poly(ctx, [
    { x: c.x - hw * 0.9, y: y0 }, { x: c.x + hw * 0.9, y: y0 },
    { x: c.x + hw * 0.9, y: y1 }, { x: c.x - hw * 0.9, y: y1 },
  ], hues[0]);
  ctx.fillStyle = hues[1];
  ctx.fillRect(c.x - hw * 0.9, y0 + (y1 - y0) * 0.62, hw * 1.8, Math.max(1, proj.s(0.2)));
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `${Math.max(5, Math.round(proj.s(0.55)))}px "DejaVu Sans", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(bn.text || 'TIDELINE', c.x, (y0 + y1) / 2);
}

export function drawLamp(ctx, proj, lp) {
  const c = proj.p(lp.x, lp.y, 0);
  const top = proj.p(lp.x, lp.y, 4.6);
  groundShadow(ctx, proj, lp.x, lp.y, 0.6, 0.4, 0.5, 0.2);
  ctx.strokeStyle = '#9aa5aa';
  ctx.lineWidth = Math.max(1.2, proj.s(0.16));
  ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  const head = proj.p(lp.x, lp.y, 4.8);
  ctx.fillStyle = '#ffe6a8';
  ctx.beginPath(); ctx.ellipse(head.x, head.y, proj.s(0.52), proj.s(0.3), 0, 0, 6.2832); ctx.fill();
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = '#ffdf9a';
  ctx.beginPath(); ctx.arc(head.x, head.y, proj.s(2.2), 0, 6.2832); ctx.fill();
  ctx.restore();
}

export function drawSign(ctx, proj, sg) {
  const c = proj.p(sg.x, sg.y, 0);
  const top = proj.p(sg.x, sg.y, 2.3);
  groundShadow(ctx, proj, sg.x, sg.y, 0.5, 0.4, 0.5, 0.2);
  ctx.strokeStyle = '#c8cfd2';
  ctx.lineWidth = Math.max(1, proj.s(0.14));
  ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  const w = proj.s(1.3), h = proj.s(1.2);
  const col = sg.kind === 'flood-corner' ? P.cyan : P.coral;
  poly(ctx, [
    { x: top.x, y: top.y - h }, { x: top.x + w, y: top.y - h * 0.18 }, { x: top.x - w, y: top.y - h * 0.18 },
  ], col, 'rgba(12,20,24,0.5)');
  ctx.fillStyle = '#0d1418';
  ctx.fillRect(top.x - w * 0.09, top.y - h * 0.68, w * 0.18, h * 0.32);
}

export function drawBoat(ctx, proj, bt, t) {
  const bob = t === undefined ? 0 : Math.sin(t * 1.1 + bt.ang * 5) * 1.5;
  const c = proj.p(bt.x, bt.y, 0);
  c.y += bob;
  const L = proj.s(bt.len), Wd = proj.s(bt.len * 0.32);
  const dx = Math.cos(bt.ang), dy = Math.sin(bt.ang) * 0.45;
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = "#03151c";
  ctx.beginPath();
  ctx.ellipse(c.x, c.y + Wd * 0.4, L * 1.05, Wd * 0.7, 0, 0, 6.2832);
  ctx.fill();
  ctx.restore();
  const bowT = { x: c.x - dx * L, y: c.y - dy * L };
  const bowB = { x: c.x - dx * L * 0.85, y: c.y - dy * L * 0.85 + Wd * 0.8 };
  const stnT = { x: c.x + dx * L, y: c.y + dy * L - Wd * 0.2 };
  const stnB = { x: c.x + dx * L * 0.7, y: c.y + dy * L * 0.7 + Wd };
  poly(ctx, [bowT, stnT, stnB, bowB], "#7a4a22", "rgba(40,22,8,0.6)");
  ctx.strokeStyle = "rgba(70,40,14,0.75)";
  ctx.lineWidth = 1;
  for (const f of [0.35, 0.65]) {
    ctx.beginPath();
    ctx.moveTo(bowT.x + (bowB.x - bowT.x) * f, bowT.y + (bowB.y - bowT.y) * f);
    ctx.lineTo(stnT.x + (stnB.x - stnT.x) * f, stnT.y + (stnB.y - stnT.y) * f);
    ctx.stroke();
  }
  poly(ctx, [
    { x: c.x - dx * L * 0.3, y: c.y - dy * L * 0.3 },
    { x: c.x + dx * L * 0.35, y: c.y + dy * L * 0.35 },
    { x: c.x + dx * L * 0.2, y: c.y + dy * L * 0.2 + Wd * 0.55 },
    { x: c.x - dx * L * 0.24, y: c.y - dy * L * 0.24 + Wd * 0.5 },
  ], "#a97c46", "rgba(60,35,12,0.5)");
  poly(ctx, [
    { x: c.x - dx * L * 0.55, y: c.y - dy * L * 0.55 },
    { x: c.x - dx * L * 0.3, y: c.y - dy * L * 0.3 },
    { x: c.x - dx * L * 0.28, y: c.y - dy * L * 0.28 + Wd * 0.32 },
    { x: c.x - dx * L * 0.53, y: c.y - dy * L * 0.53 + Wd * 0.32 },
  ], "#5a3416", "rgba(30,18,6,0.6)");
  const mast = proj.p(bt.x, bt.y, bt.len * 0.85);
  mast.y += bob;
  ctx.strokeStyle = "#5a3416";
  ctx.lineWidth = Math.max(2, proj.s(0.18));
  ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(mast.x, mast.y); ctx.stroke();
  const s0 = { x: mast.x, y: mast.y };
  const s1 = { x: c.x + dx * L * 0.62, y: c.y + dy * L * 0.62 };
  const s2 = { x: c.x - dx * L * 0.32, y: c.y - dy * L * 0.32 };
  ctx.fillStyle = "#e8c98a";
  ctx.strokeStyle = "rgba(120,70,40,0.55)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(s0.x, s0.y); ctx.lineTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "rgba(120,70,40,0.4)";
  ctx.lineWidth = 1;
  for (const u of [0.33, 0.66]) {
    const ax = s0.x + (s1.x - s0.x) * u, ay = s0.y + (s1.y - s0.y) * u;
    const bx = s0.x + (s2.x - s0.x) * u, by = s0.y + (s2.y - s0.y) * u;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  }
  ctx.strokeStyle = "#c2452d";
  ctx.lineWidth = Math.max(2, proj.s(0.22));
  ctx.beginPath();
  ctx.moveTo(s1.x + (s0.x - s1.x) * 0.12, s1.y + (s0.y - s1.y) * 0.12);
  ctx.lineTo(s2.x + (s0.x - s2.x) * 0.12, s2.y + (s0.y - s2.y) * 0.12);
  ctx.stroke();
  void rand;
}

export function drawStand(ctx, proj, st, t) {
  const c = Math.cos(st.ang), s = Math.sin(st.ang);
  const nx = -s, ny = c;
  groundShadow(ctx, proj, st.x, st.y, st.len * 0.5, 0.22, st.ang, 0.26);
  const rows = st.rows || 5;
  const rowColors = ["#e8543c", "#f2c33d", "#2fa39e", "#f4f4ee", "#2f8fd6"];
  for (let r = rows - 1; r >= 0; r -= 1) {
    const off = r * 1.5;
    const h = 1.4 + r * 1.15;
    isoBox(ctx, proj, st.x + nx * off, st.y + ny * off, st.len, 1.5, h, st.ang,
      rowColors[r % rowColors.length], { edge: "rgba(30,40,45,0.30)" });
    const crowdN = 48;
    const skins = ["#f2c9a0", "#e8b88a", "#d9a06b", "#c98d5f"];
    const shirts = ["#ef5a3c", "#f2c33d", "#2f8fd6", "#f4f4ee", "#2b3b45", "#e84393", "#ffb44a", "#2fa39e"];
    for (let k = 0; k < crowdN; k += 1) {
      for (let row2 = 0; row2 < 2; row2 += 1) {
        const along = ((k + 0.5) / crowdN - 0.5) * (st.len - 2.5);
        const across = (row2 - 0.5) * 0.72;
        const wx = st.x + nx * off + c * along + nx * across;
        const wy = st.y + ny * off + s * along + ny * across;
        const sp = proj.p(wx, wy, h);
        const bob = proj.s(Math.sin(k * 2.3 + row2 * 1.7 + t + r) * 0.05);
        const tone = shirts[(k + row2 * 5 + r * 3) % shirts.length];
        const skin = skins[(k + row2 * 3 + r) % skins.length];
        const w = Math.max(1.5, proj.s(0.55));
        const bodyH = Math.max(2, proj.s(0.85));
        const headR = Math.max(1.5, proj.s(0.33));
        ctx.fillStyle = tone;
        ctx.beginPath();
        ctx.moveTo(sp.x - w * 0.55, sp.y + bob);
        ctx.lineTo(sp.x - w * 0.42, sp.y - bodyH + bob);
        ctx.lineTo(sp.x + w * 0.42, sp.y - bodyH + bob);
        ctx.lineTo(sp.x + w * 0.55, sp.y + bob);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = skin;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y - bodyH - headR * 0.8 + bob, headR, 0, 6.2832);
        ctx.fill();
      }
    }
  }
  const rowsN = rows - 1;
  const bx = st.x + nx * rowsN * 1.5;
  const by = st.y + ny * rowsN * 1.5;
  const topZ = 1.4 + rowsN * 1.15;
  const eaveL = proj.p(bx - c * st.len * 0.52, by - s * st.len * 0.52, topZ + 3.8);
  const eaveR = proj.p(bx + c * st.len * 0.52, by + s * st.len * 0.52, topZ + 3.8);
  const frontL = proj.p(bx - c * st.len * 0.52 + nx * 4.2, by - s * st.len * 0.52 + ny * 4.2, topZ + 2.8);
  const frontR = proj.p(bx + c * st.len * 0.52 + nx * 4.2, by + s * st.len * 0.52 + ny * 4.2, topZ + 2.8);
  poly(ctx, [eaveL, eaveR, frontR, frontL], "#d9b06a", "rgba(30,40,45,0.25)");
  const thatchLerp = (a, b, u) => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
  ctx.strokeStyle = "rgba(120,90,40,0.55)";
  ctx.lineWidth = Math.max(1, proj.s(0.12));
  for (const u of [0.2, 0.4, 0.6, 0.8]) {
    const l0 = thatchLerp(eaveL, frontL, u), r0 = thatchLerp(eaveR, frontR, u);
    ctx.beginPath(); ctx.moveTo(l0.x, l0.y); ctx.lineTo(r0.x, r0.y); ctx.stroke();
  }
  const fy0 = (eaveL.y + eaveR.y) / 2;
  const fx0 = Math.min(eaveL.x, eaveR.x);
  const fw = Math.abs(eaveR.x - eaveL.x);
  const fh = proj.s(0.5);
  const nSq = 24;
  for (let q = 0; q < nSq; q += 1) {
    ctx.fillStyle = q % 2 ? "#11181c" : "#f4f4ee";
    ctx.fillRect(fx0 + (fw * q) / nSq, fy0 - fh / 2, fw / nSq + 1, fh);
  }
  for (const end of [-1, 1]) {
    const px = st.x + c * st.len * 0.56 * end;
    const py = st.y + s * st.len * 0.56 * end;
    const base = proj.p(px, py, 0);
    const top = proj.p(px, py, 2.4);
    ctx.strokeStyle = "rgba(30,40,45,0.5)";
    ctx.lineWidth = Math.max(1, proj.s(0.1));
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    ctx.fillStyle = end < 0 ? "#ef5a3c" : "#2f8fd6";
    ctx.beginPath();
    ctx.arc(top.x, top.y, proj.s(1.7), Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(30,40,45,0.35)";
    ctx.lineWidth = Math.max(1, proj.s(0.08));
    ctx.beginPath(); ctx.moveTo(top.x - proj.s(1.7), top.y); ctx.lineTo(top.x + proj.s(1.7), top.y); ctx.stroke();
  }
}

export function drawKaramba(ctx, proj, k, t) {
  const c = Math.cos(k.ang), s = Math.sin(k.ang);
  const hs = k.size / 2;
  const bob = Math.sin(t * 1.2 + k.x * 0.1) * 0.15;
  const z = bob;
  const corner = (a, b) => proj.p(k.x + c * a - s * b, k.y + s * a + c * b, z);
  const p1 = corner(-hs, -hs), p2 = corner(hs, -hs), p3 = corner(hs, hs), p4 = corner(-hs, hs);
  poly(ctx, [p1, p2, p3, p4], "rgba(8,45,60,0.85)", "rgba(0,0,0,0.35)");
  ctx.strokeStyle = "rgba(200,220,220,0.35)";
  ctx.lineWidth = Math.max(1, proj.s(0.06));
  for (let u = 0.25; u < 1; u += 0.25) {
    const a0 = { x: p1.x + (p2.x - p1.x) * u, y: p1.y + (p2.y - p1.y) * u };
    const a1 = { x: p4.x + (p3.x - p4.x) * u, y: p4.y + (p3.y - p4.y) * u };
    ctx.beginPath(); ctx.moveTo(a0.x, a0.y); ctx.lineTo(a1.x, a1.y); ctx.stroke();
    const b0 = { x: p1.x + (p4.x - p1.x) * u, y: p1.y + (p4.y - p1.y) * u };
    const b1 = { x: p2.x + (p3.x - p2.x) * u, y: p2.y + (p3.y - p2.y) * u };
    ctx.beginPath(); ctx.moveTo(b0.x, b0.y); ctx.lineTo(b1.x, b1.y); ctx.stroke();
  }
  ctx.strokeStyle = "#8a6a3d";
  ctx.lineWidth = Math.max(2, proj.s(0.5));
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y); ctx.closePath();
  ctx.stroke();
  ctx.lineWidth = Math.max(1.5, proj.s(0.35));
  ctx.beginPath();
  ctx.moveTo((p1.x + p2.x) / 2, (p1.y + p2.y) / 2); ctx.lineTo((p4.x + p3.x) / 2, (p4.y + p3.y) / 2);
  ctx.moveTo((p1.x + p4.x) / 2, (p1.y + p4.y) / 2); ctx.lineTo((p2.x + p3.x) / 2, (p2.y + p3.y) / 2);
  ctx.stroke();
  for (const p of [p1, p2, p3, p4]) {
    ctx.fillStyle = "#ff7a2e";
    ctx.beginPath();
    ctx.arc(p.x, p.y - proj.s(0.3), Math.max(2.5, proj.s(0.7)), 0, 6.2832);
    ctx.fill();
    ctx.fillStyle = "#f4f4ee";
    ctx.beginPath();
    ctx.arc(p.x, p.y - proj.s(0.55), Math.max(1.2, proj.s(0.32)), 0, 6.2832);
    ctx.fill();
  }
  isoBox(ctx, proj, k.x, k.y, 2.6, 2.6, 1.8, k.ang, "#c9a86a", { edge: "rgba(30,40,45,0.3)" });
}

export function drawPost(ctx, proj, pt) {
  const a = proj.p(pt.x, pt.y, 0);
  const b = proj.p(pt.x, pt.y, 0.8);
  ctx.strokeStyle = '#818b8f';
  ctx.lineWidth = Math.max(1, proj.s(0.15));
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  const tx = Math.cos(pt.ang) * 4.2, ty = Math.sin(pt.ang) * 4.2;
  const c = proj.p(pt.x + tx, pt.y + ty, 0.7);
  ctx.strokeStyle = 'rgba(226,232,234,0.95)';
  ctx.lineWidth = Math.max(1.2, proj.s(0.26));
  ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.stroke();
  // a second rail, so a run of posts reads as a guardrail rather than a wire
  const a2 = proj.p(pt.x, pt.y, 0.42);
  const c2 = proj.p(pt.x + tx, pt.y + ty, 0.42);
  ctx.strokeStyle = 'rgba(206,213,215,0.85)';
  ctx.lineWidth = Math.max(1, proj.s(0.2));
  ctx.beginPath(); ctx.moveTo(a2.x, a2.y); ctx.lineTo(c2.x, c2.y); ctx.stroke();
}

const PARASOL = [['#e8503a', '#f4f1e6'], ['#2f8fd6', '#f4f1e6'], ['#f2c33d', '#f4f1e6'], ['#2fa9a6', '#f4f1e6']];

/** Beach dressing: striped parasols, sun loungers, driftwood. */
export function drawBeachProp(ctx, proj, b, t) {
  const base = proj.p(b.x, b.y, 0);
  if (b.kind === 'parasol') {
    groundShadow(ctx, proj, b.x, b.y, 1.6, 0.4, 0.5, 0.22);
    const poleH = 2.5;
    const top = proj.p(b.x, b.y, poleH);
    ctx.strokeStyle = '#d8d2c4';
    ctx.lineWidth = Math.max(1, proj.s(0.1));
    ctx.beginPath(); ctx.moveTo(base.x - proj.s(0.35), base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    const r = proj.s(1.5), cols = PARASOL[b.hue % 4];
    const sway = Math.sin(t * 1.2 + b.x * 0.1) * 0.05;
    for (let i = 0; i < 8; i += 1) {
      const a0 = (i / 8) * 6.2832 + sway;
      const a1 = ((i + 1) / 8) * 6.2832 + sway;
      poly(ctx, [
        { x: top.x, y: top.y },
        { x: top.x + Math.cos(a0) * r, y: top.y + Math.sin(a0) * r * 0.5 },
        { x: top.x + Math.cos(a1) * r, y: top.y + Math.sin(a1) * r * 0.5 },
      ], i % 2 ? cols[0] : cols[1]);
    }
  } else if (b.kind === 'lounger') {
    groundShadow(ctx, proj, b.x, b.y, 1.15, 0.42, b.ang, 0.20);
    const cols = ['#f4f1e6', '#e8503a', '#2f8fd6'][b.hue % 3];
    isoBox(ctx, proj, b.x, b.y, 2.0, 0.85, 0.32, b.ang, cols, { edge: 'rgba(60,50,36,0.3)' });
    const back = proj.p(b.x - Math.cos(b.ang) * 0.85, b.y - Math.sin(b.ang) * 0.85, 0.32);
    const backTop = proj.p(b.x - Math.cos(b.ang) * 1.0, b.y - Math.sin(b.ang) * 1.0, 0.75);
    ctx.strokeStyle = cols;
    ctx.lineWidth = Math.max(1.5, proj.s(0.14));
    ctx.beginPath(); ctx.moveTo(back.x, back.y); ctx.lineTo(backTop.x, backTop.y); ctx.stroke();
  } else {
    // driftwood: a bleached log half-buried in the sand
    groundShadow(ctx, proj, b.x, b.y, 1.1, 0.34, b.ang, 0.16);
    const dx = Math.cos(b.ang) * 1.35, dy = Math.sin(b.ang) * 0.5;
    poly(ctx, [
      { x: base.x - dx, y: base.y - dy },
      { x: base.x + dx, y: base.y + dy },
      { x: base.x + dx - proj.s(0.1), y: base.y + dy - proj.s(0.28) },
      { x: base.x - dx + proj.s(0.1), y: base.y - dy - proj.s(0.28) },
    ], '#b9a98d', 'rgba(120,102,78,0.5)');
    ctx.strokeStyle = 'rgba(120,102,78,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(base.x - dx * 0.6, base.y - dy * 0.6 - proj.s(0.13));
    ctx.lineTo(base.x + dx * 0.6, base.y + dy * 0.6 - proj.s(0.13));
    ctx.stroke();
  }
}
