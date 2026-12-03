// The player coupe and its rivals, lofted from cross-sections so the silhouette is a real
// wedge-nose fastback coupe: low splitter, flared arches, tapered cabin, rear wing, decals,
// lit headlights. Every polygon is projected, so the car shares the circuit's perspective.
//
// Depth sorting is global: each emitted element carries the world depth of its centroid and
// the list is drawn far-to-near, which keeps wheels, wing and body correct from every angle.

import { depthOf } from './projection.js';
import { RIVALS as AI_RIVALS } from './ai.js';

// Six-car grid: the player coupe (built by the caller) plus the five rivals defined in ai.js.
// ai.js is the single source of truth for rival identity so main.js can keep importing RIVALS
// from there; cars.js re-exports it and adds the full roster helper.
export const RIVALS = AI_RIVALS;
export const GRID_SIZE = RIVALS.length + 1;

export const PLAYER_LIVERY = { name: 'VEGA RYDER', paint: '#e8442f', trim: '#ffd479', number: '1' };

/** Every car identity on the grid, player first — for results tables and the minimap legend. */
export function gridRoster() {
  return [{ id: 'player', ...PLAYER_LIVERY, isPlayer: true }].concat(
    RIVALS.map((r) => ({ id: r.id, name: r.name, paint: r.paint, trim: r.trim, number: r.number, isPlayer: false })),
  );
}


export function shadeHex(hex, k) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}

/** car-local (lx forward, ly left, lz up) -> world point */
function W(car, lx, ly, lz) {
  const c = Math.cos(car.angle), s = Math.sin(car.angle);
  return { x: car.x + lx * c - ly * s, y: car.y + lx * s + ly * c, z: lz };
}

// Body cross-sections: lx, half-width, bottom z, top z. Nose at +2.30, tail at -2.24.
const BODY = [
  [2.30, 0.42, 0.34, 0.50],   // nose tip
  [2.10, 0.78, 0.30, 0.62],   // front lip
  [1.72, 0.92, 0.27, 0.72],   // bumper
  [1.28, 0.96, 0.24, 0.79],   // front arch
  [0.72, 0.94, 0.23, 0.83],   // cowl
  [0.10, 0.92, 0.23, 0.86],   // door
  [-0.62, 0.94, 0.23, 0.86],  // rear haunch
  [-1.20, 0.98, 0.24, 0.82],  // rear arch
  [-1.80, 0.94, 0.27, 0.76],  // tail
  [-2.24, 0.74, 0.32, 0.66],  // diffuser
];

// Greenhouse cross-sections: narrower, sitting on the body.
const CABIN = [
  [0.92, 0.60, 0.83, 0.87],
  [0.58, 0.74, 0.83, 1.14],
  [0.02, 0.76, 0.83, 1.22],
  [-0.56, 0.72, 0.82, 1.18],
  [-1.04, 0.62, 0.78, 0.96],
  [-1.30, 0.46, 0.74, 0.82],
];

// MODEL BODI PER MOBIL: bentuk bodi, kabin, roda, dan sayap dibedakan jelas
// supaya tiap mobil terbaca sebagai model berbeda, bukan cuma warna.
// Sections: [lx, halfW, botZ, topZ] dari hidung (+) ke ekor (-).
const BODY_F1 = [
  [2.55, 0.30, 0.30, 0.44],
  [2.20, 0.42, 0.28, 0.50],
  [1.60, 0.50, 0.26, 0.55],
  [0.80, 0.52, 0.25, 0.58],
  [0.10, 0.55, 0.25, 0.60],
  [-0.70, 0.55, 0.25, 0.58],
  [-1.50, 0.52, 0.26, 0.55],
  [-2.30, 0.48, 0.28, 0.52],
];
const CABIN_F1 = [
  [0.55, 0.30, 0.58, 0.72],
  [0.10, 0.34, 0.58, 0.78],
  [-0.45, 0.32, 0.58, 0.74],
  [-0.80, 0.24, 0.56, 0.66],
];
const BODY_NASCAR = [
  [2.45, 0.55, 0.32, 0.55],
  [2.10, 0.85, 0.28, 0.66],
  [1.50, 0.95, 0.26, 0.78],
  [0.70, 0.97, 0.25, 0.84],
  [-0.10, 0.97, 0.25, 0.86],
  [-0.90, 0.97, 0.25, 0.84],
  [-1.60, 0.96, 0.26, 0.80],
  [-2.30, 0.80, 0.30, 0.70],
];
const CABIN_NASCAR = [
  [0.95, 0.62, 0.84, 0.95],
  [0.50, 0.74, 0.84, 1.18],
  [-0.10, 0.76, 0.84, 1.24],
  [-0.70, 0.72, 0.84, 1.20],
  [-1.15, 0.60, 0.80, 1.00],
];
const BODY_TOURER = [
  [2.20, 0.45, 0.34, 0.52],
  [1.95, 0.80, 0.30, 0.64],
  [1.55, 0.92, 0.27, 0.74],
  [0.90, 0.95, 0.25, 0.82],
  [0.10, 0.94, 0.25, 0.86],
  [-0.70, 0.95, 0.25, 0.86],
  [-1.30, 0.94, 0.26, 0.82],
  [-1.90, 0.88, 0.28, 0.76],
  [-2.20, 0.70, 0.32, 0.66],
];
const CABIN_TOURER = [
  [0.95, 0.62, 0.82, 0.95],
  [0.55, 0.76, 0.82, 1.22],
  [-0.05, 0.78, 0.82, 1.30],
  [-0.65, 0.74, 0.82, 1.26],
  [-1.20, 0.62, 0.78, 1.02],
];
const BODY_DRIFT = [
  [2.35, 0.50, 0.30, 0.48],
  [2.05, 0.88, 0.26, 0.60],
  [1.60, 1.02, 0.24, 0.70],
  [1.00, 1.06, 0.22, 0.76],
  [0.20, 1.05, 0.22, 0.78],
  [-0.60, 1.06, 0.22, 0.78],
  [-1.30, 1.04, 0.24, 0.74],
  [-1.90, 0.98, 0.26, 0.68],
  [-2.30, 0.78, 0.30, 0.60],
];
const CABIN_DRIFT = [
  [0.90, 0.58, 0.76, 0.84],
  [0.50, 0.72, 0.76, 1.08],
  [-0.05, 0.74, 0.76, 1.14],
  [-0.65, 0.70, 0.76, 1.10],
  [-1.10, 0.58, 0.74, 0.92],
];
const BODY_PROTO = [
  [2.60, 0.35, 0.28, 0.42],
  [2.25, 0.60, 0.26, 0.50],
  [1.70, 0.80, 0.24, 0.58],
  [1.00, 0.88, 0.23, 0.64],
  [0.20, 0.90, 0.23, 0.66],
  [-0.60, 0.92, 0.23, 0.66],
  [-1.40, 0.90, 0.24, 0.62],
  [-2.10, 0.84, 0.26, 0.56],
  [-2.45, 0.60, 0.30, 0.48],
];
const CABIN_PROTO = [
  [0.85, 0.50, 0.64, 0.78],
  [0.40, 0.62, 0.64, 0.96],
  [-0.20, 0.64, 0.64, 1.00],
  [-0.80, 0.58, 0.64, 0.92],
  [-1.25, 0.44, 0.62, 0.76],
];
export const MODELS = {
  gt: { body: BODY, cabin: CABIN, wheelTrack: 1.04, wheelSize: 1.0, wing: { w: 1.02, h: 0.98, chord: 0.22, front: false } },
  f1: { body: BODY_F1, cabin: CABIN_F1, wheelTrack: 1.18, wheelSize: 1.18, wing: { w: 1.15, h: 1.05, chord: 0.30, front: true } },
  nascar: { body: BODY_NASCAR, cabin: CABIN_NASCAR, wheelTrack: 1.04, wheelSize: 1.0, wing: { w: 1.10, h: 1.15, chord: 0.18, front: false } },
  tourer: { body: BODY_TOURER, cabin: CABIN_TOURER, wheelTrack: 1.04, wheelSize: 1.0, wing: { w: 0.95, h: 0.92, chord: 0.15, front: false } },
  drift: { body: BODY_DRIFT, cabin: CABIN_DRIFT, wheelTrack: 1.08, wheelSize: 1.05, wing: { w: 1.20, h: 1.10, chord: 0.35, front: false } },
  proto: { body: BODY_PROTO, cabin: CABIN_PROTO, wheelTrack: 1.06, wheelSize: 1.02, wing: { w: 1.12, h: 1.02, chord: 0.28, front: false } },
};

function loft(car, proj, sections, opt) {
  const out = [];
  const base = opt.base;
  const dark = shadeHex(base, 0.60);
  const side = shadeHex(base, 0.82);
  const top = shadeHex(base, 1.22);
  for (let i = 0; i < sections.length - 1; i += 1) {
    const a = sections[i], b = sections[i + 1];
    const mid = (a[0] + b[0]) / 2;
    // left flank (ly = +w)
    const lw = [W(car, a[0], a[1], a[2]), W(car, b[0], b[1], b[2]), W(car, b[0], b[1], b[3]), W(car, a[0], a[1], a[3])];
    out.push({ d: depthOf(lw[0].x + lw[2].x, lw[0].y + lw[2].y) / 2 + 0.6, pts: lw.map((q) => proj.p(q.x, q.y, q.z)), fill: side });
    // right flank (ly = -w)
    const rw = [W(car, a[0], -a[1], a[2]), W(car, b[0], -b[1], b[2]), W(car, b[0], -b[1], b[3]), W(car, a[0], -a[1], a[3])];
    out.push({ d: depthOf(rw[0].x + rw[2].x, rw[0].y + rw[2].y) / 2 - 0.6, pts: rw.map((q) => proj.p(q.x, q.y, q.z)), fill: dark });
    // deck
    const tp = [W(car, a[0], a[1], a[3]), W(car, b[0], b[1], b[3]), W(car, b[0], -b[1], b[3]), W(car, a[0], -a[1], a[3])];
    out.push({ d: depthOf(tp[0].x + tp[2].x, tp[0].y + tp[2].y) / 2, pts: tp.map((q) => proj.p(q.x, q.y, q.z)), fill: top });
    if (opt.glass) {
      // window band inset just above the deck line, on both flanks
      for (const sgn of [1, -1]) {
        const g0 = a[3] - 0.02, g1 = b[3] - 0.02;
        const inA = a[1] * 0.985, inB = b[1] * 0.985;
        const gp = [W(car, a[0], sgn * inA, g0 - (a[3] - a[2]) * 0.34), W(car, b[0], sgn * inB, g1 - (b[3] - b[2]) * 0.34),
          W(car, b[0], sgn * inB, g1 - 0.02), W(car, a[0], sgn * inA, g0 - 0.02)];
        out.push({
          d: depthOf(gp[0].x + gp[2].x, gp[0].y + gp[2].y) / 2 + (sgn > 0 ? 0.7 : -0.7),
          pts: gp.map((q) => proj.p(q.x, q.y, q.z)), fill: 'rgba(22,44,56,0.93)',
        });
      }
    }
    void mid;
  }
  return out;
}

function rect(car, proj, lx, ly, lz, w, h, depthBias) {
  const a = W(car, lx - w, ly, lz);
  const b = W(car, lx + w, ly, lz);
  return { pts: [], d: 0, _a: a, _b: b, _h: h, depthBias };
}
void rect;

export function drawCar(ctx, proj, car, t, isPlayer) {
  const paint = car.paint;
  const M = MODELS[car.body] || MODELS.gt;
  const WW = M.wing;
  const bodyWAt = (lx) => {
    const sec = M.body;
    if (lx >= sec[0][0]) return sec[0][1];
    for (let i = 0; i < sec.length - 1; i += 1) {
      const a = sec[i], b = sec[i + 1];
      if (lx <= a[0] && lx >= b[0]) {
        const f = (a[0] - lx) / (a[0] - b[0]);
        return a[1] + (b[1] - a[1]) * f;
      }
    }
    return sec[sec.length - 1][1];
  };
  const noseW = bodyWAt(2.06);
  const tailW = bodyWAt(-2.18);
  const doorW = bodyWAt(-0.15);
  const els = [];

  const shadowC = proj.p(car.x + 0.55, car.y + 0.4, 0);
  els.push({
    d: -1e6,
    draw() {
      ctx.save();
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = '#04141b';
      ctx.beginPath();
      ctx.ellipse(shadowC.x, shadowC.y, proj.s(2.85), proj.s(1.5), Math.atan2(0.42, 0.72), 0, 6.2832);
      ctx.fill();
      if (isPlayer) {
        // a wide soft ring on the tarmac so the player is never lost in a pack
        const g = proj.p(car.x, car.y, 0);
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = '#7ff0e4';
        ctx.lineWidth = Math.max(1.5, proj.s(0.18));
        ctx.beginPath();
        ctx.ellipse(g.x, g.y, proj.s(3.35), proj.s(1.72), Math.atan2(0.42, 0.72), 0, 6.2832);
        ctx.stroke();
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = '#7ff0e4';
        ctx.beginPath();
        ctx.ellipse(g.x, g.y, proj.s(3.35), proj.s(1.72), Math.atan2(0.42, 0.72), 0, 6.2832);
        ctx.fill();
      }
      ctx.restore();
    },
  });

  // ---- wheels ----
  const wt = M.wheelTrack;
  const wheels = [
    { lx: 1.34, ly: wt, steer: true },
    { lx: 1.34, ly: -wt, steer: true },
    { lx: -1.28, ly: wt, steer: false },
    { lx: -1.28, ly: -wt, steer: false },
  ];
  for (const wl of wheels) {
    const wp = W(car, wl.lx, wl.ly, 0.34);
    const c = proj.p(wp.x, wp.y, wp.z);
    const fwd = W(car, wl.lx + 1, wl.ly, 0.34);
    const fp = proj.p(fwd.x, fwd.y, fwd.z);
    const ang = Math.atan2(fp.y - c.y, fp.x - c.x);
    const spin = car.wheelSpin || 0;
    els.push({
      d: depthOf(wp.x, wp.y) - 0.15,
      draw() {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(ang);
        const L = proj.s(0.62 * M.wheelSize), H = proj.s(0.36 * M.wheelSize);
        ctx.fillStyle = '#11171b';
        ctx.beginPath(); ctx.ellipse(0, 0, L, H, 0, 0, 6.2832); ctx.fill();
        ctx.fillStyle = '#39434a';
        ctx.beginPath(); ctx.ellipse(0, 0, L * 0.55, H * 0.56, 0, 0, 6.2832); ctx.fill();
        // rotating spoke pair so wheel spin is visible
        ctx.fillStyle = shadeHex(paint, 0.95);
        for (let k = 0; k < 2; k += 1) {
          const a = spin + k * 1.571;
          ctx.beginPath();
          ctx.ellipse(Math.cos(a) * L * 0.3, Math.sin(a) * H * 0.3, L * 0.2, H * 0.2, 0, 0, 6.2832);
          ctx.fill();
        }
        ctx.restore();
      },
    });
  }

  // ---- lofted body + cabin ----
  for (const f of loft(car, proj, M.body, { base: paint })) els.push({ d: f.d, draw: () => fillPoly(ctx, f.pts, f.fill) });
  for (const f of loft(car, proj, M.cabin, { base: shadeHex(paint, 0.9), glass: true })) els.push({ d: f.d + 0.2, draw: () => fillPoly(ctx, f.pts, f.fill) });

  // ---- rear wing: blade + two uprights ----
  const blade = [
    W(car, -1.94, WW.w, WW.h), W(car, -1.94 - WW.chord, WW.w, WW.h),
    W(car, -1.94 - WW.chord, -WW.w, WW.h), W(car, -1.94, -WW.w, WW.h),
  ];
  els.push({
    d: depthOf(blade[0].x, blade[0].y) - 0.4,
    draw() {
      fillPoly(ctx, blade.map((q) => proj.p(q.x, q.y, q.z)), shadeHex(paint, 0.55));
      // blade thickness: extrude the top face upward a little to read as a plate
      fillPoly(ctx, blade.map((q) => proj.p(q.x, q.y, q.z + 0.16)), shadeHex(paint, 0.42));
    },
  });

  // wing uprights, drawn as thin dark plates
  for (const sgn of [1, -1]) {
    const uw = bodyWAt(-2.0);
    const a = W(car, -2.0, sgn * uw * 0.75, 0.78);
    const b = W(car, -2.0, sgn * uw * 0.82, 0.78);
    const c1 = W(car, -2.0, sgn * uw * 0.82, WW.h);
    const d1 = W(car, -2.0, sgn * uw * 0.75, WW.h);
    els.push({
      d: depthOf(a.x, a.y) - 0.3,
      draw: () => fillPoly(ctx, [a, b, c1, d1].map((q) => proj.p(q.x, q.y, q.z)), '#20272b'),
    });
  }

  // ---- front wing (F1 open-wheel only) ----
  if (WW.front) {
    const fw = [
      W(car, 2.42, WW.w, 0.32), W(car, 2.55, WW.w, 0.32),
      W(car, 2.55, -WW.w, 0.32), W(car, 2.42, -WW.w, 0.32),
    ];
    els.push({
      d: depthOf(fw[0].x, fw[0].y) + 0.4,
      draw: () => fillPoly(ctx, fw.map((q) => proj.p(q.x, q.y, q.z)), shadeHex(paint, 0.55)),
    });
  }

  // ---- headlights (nose, both flanks) + tail lamps ----
  els.push({
    d: depthOf(...noseDepth(car, 2.02)) + 1.2,
    draw() {
      for (const sgn of [1, -1]) {
        const hl = [
          W(car, 2.06, sgn * noseW * 0.38, 0.50), W(car, 2.06, sgn * noseW * 0.92, 0.50),
          W(car, 2.06, sgn * noseW * 0.92, 0.62), W(car, 2.06, sgn * noseW * 0.38, 0.62),
        ];
        fillPoly(ctx, hl.map((q) => proj.p(q.x, q.y, q.z)), '#fff3cf');
        const gl = proj.p(W(car, 2.12, sgn * noseW * 0.65, 0.56).x, W(car, 2.12, sgn * noseW * 0.65, 0.56).y, 0.56);
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = '#ffeeb8';
        ctx.beginPath(); ctx.arc(gl.x, gl.y, proj.s(0.95), 0, 6.2832); ctx.fill();
        ctx.restore();
      }
    },
  });
  els.push({
    d: depthOf(...noseDepth(car, -2.1)) - 1.2,
    draw() {
      for (const sgn of [1, -1]) {
        const tl = [
          W(car, -2.18, sgn * tailW * 0.32, 0.52), W(car, -2.18, sgn * tailW * 0.95, 0.52),
          W(car, -2.18, sgn * tailW * 0.95, 0.64), W(car, -2.18, sgn * tailW * 0.32, 0.64),
        ];
        fillPoly(ctx, tl.map((q) => proj.p(q.x, q.y, q.z)), '#e8362c');
      }
    },
  });

  // ---- side decal stripe, one per flank, sitting proud of the paint ----
  for (const sgn of [1, -1]) {
    const pts = [
      W(car, 1.5, sgn * (doorW + 0.02), 0.50), W(car, -1.55, sgn * (doorW + 0.045), 0.50),
      W(car, -1.55, sgn * (doorW + 0.045), 0.61), W(car, 1.5, sgn * (doorW + 0.02), 0.61),
    ];
    els.push({
      d: depthOf(pts[0].x, pts[0].y) + (sgn > 0 ? 0.55 : -0.55),
      draw: () => fillPoly(ctx, pts.map((q) => proj.p(q.x, q.y, q.z)), car.trim),
    });
  }

  // ---- number roundel on the door ----
  const doorPt = proj.p(W(car, -0.15, doorW + 0.03, 0.66).x, W(car, -0.15, doorW + 0.03, 0.66).y, 0.66);
  els.push({
    d: depthOf(W(car, -0.15, doorW + 0.03, 0).x, W(car, -0.15, doorW + 0.03, 0).y) + 0.6,
    draw() {
      ctx.save();
      ctx.fillStyle = '#f5f2e6';
      ctx.beginPath(); ctx.ellipse(doorPt.x, doorPt.y, proj.s(0.42), proj.s(0.30), 0, 0, 6.2832); ctx.fill();
      ctx.fillStyle = '#20262a';
      ctx.font = `${Math.max(6, Math.round(proj.s(0.36)))}px "URW Gothic","DejaVu Sans",sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(car.number || '7', doorPt.x, doorPt.y + 0.5);
      ctx.restore();
    },
  });

  // ---- brake light glow when the player is on the brakes ----
  if (car.braking) {
    const bp = proj.p(W(car, -2.3, 0, 0.58).x, W(car, -2.3, 0, 0.58).y, 0.58);
    els.push({
      d: depthOf(...noseDepth(car, -2.3)) - 1.4,
      draw() {
        ctx.save(); ctx.globalAlpha = 0.42; ctx.fillStyle = '#ff4c3a';
        ctx.beginPath(); ctx.arc(bp.x, bp.y, proj.s(1.1), 0, 6.2832); ctx.fill(); ctx.restore();
      },
    });
  }

  // ---- NOS flame + light trail: a long glowing trail behind the car while NOS is active ----
  if (car.nosActive) {
    const tailP = proj.p(W(car, -2.45, 0, 0.45).x, W(car, -2.45, 0, 0.45).y, 0.45);
    const noseP = proj.p(W(car, -1.0, 0, 0.45).x, W(car, -1.0, 0, 0.45).y, 0.45);
    const fang = Math.atan2(tailP.y - noseP.y, tailP.x - noseP.x);
    const flick = 0.8 + 0.25 * Math.sin(t * 40);
    els.push({
      d: depthOf(...noseDepth(car, -2.45)) - 1.6,
      draw() {
        ctx.save();
        ctx.translate(tailP.x, tailP.y);
        ctx.rotate(fang);
        const trailCols = ["#fff3cf", "#ffd94d", "#ffb03a", "#ff7a2e", "#ff4a2e", "#e81e1e", "#c21414", "#8f0d0d"];
        for (let i = 0; i < 8; i += 1) {
          const back = i * proj.s(1.15);
          const len = proj.s((2.1 - i * 0.18) * flick);
          const wid = proj.s((0.95 - i * 0.08) * flick);
          ctx.globalAlpha = 0.75 - i * 0.07;
          ctx.fillStyle = trailCols[i];
          ctx.beginPath(); ctx.ellipse(back, 0, len, wid, 0, 0, 6.2832); ctx.fill();
        }
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = "#ff5a1f";
        ctx.beginPath(); ctx.ellipse(0, 0, proj.s(2.6 * flick), proj.s(0.85 * flick), 0, 0, 6.2832); ctx.fill();
        ctx.fillStyle = "#ffd94d";
        ctx.beginPath(); ctx.ellipse(0, 0, proj.s(1.7 * flick), proj.s(0.6 * flick), 0, 0, 6.2832); ctx.fill();
        ctx.fillStyle = "#fff3cf";
        ctx.beginPath(); ctx.ellipse(0, 0, proj.s(0.9 * flick), proj.s(0.38 * flick), 0, 0, 6.2832); ctx.fill();
        ctx.restore();
      },
    });
  }
  // ---- bump flash: bright ring right after a car-car hit ----
  if (car.bump > 0) {
    const bp2 = proj.p(car.x, car.y, 0.6);
    els.push({
      d: depthOf(car.x, car.y) + 1.5,
      draw() {
        ctx.save();
        ctx.globalAlpha = Math.min(0.7, car.bump * 2);
        ctx.strokeStyle = "#ffd94d";
        ctx.lineWidth = Math.max(2, proj.s(0.22));
        ctx.beginPath();
        ctx.ellipse(bp2.x, bp2.y, proj.s(3.0), proj.s(1.6), Math.atan2(0.42, 0.72), 0, 6.2832);
        ctx.stroke();
        ctx.restore();
      },
    });
  }

  els.sort((a, b) => a.d - b.d);
  for (const e of els) e.draw();
}

function noseDepth(car, lx) {
  const p = W(car, lx, 0, 0);
  return [p.x, p.y];
}

function fillPoly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}
