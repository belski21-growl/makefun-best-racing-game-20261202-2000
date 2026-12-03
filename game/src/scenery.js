// Trackside clutter, placed relative to the racing line so nothing can ever land on the road.
// All positions are world metres; the renderer sorts them by ground depth.

import { rand } from './config.js';

export function buildScenery(track, coast, halfWidth) {
  const palms = [], houses = [], rocks = [], banners = [], posts = [], bushes = [], signs = [], lamps = [], boats = [], stands = [], karamba = [];
  const N = track.count;

  for (let i = 0; i < N; i += 1) {
    const p = track.points[i];

    if (i % 3 === 0 && p.curv > 0.0075) {
      const side = curvatureSide(track, i);
      posts.push({ x: p.x + p.nx * (halfWidth + 1.9) * side, y: p.y + p.ny * (halfWidth + 1.9) * side, ang: Math.atan2(p.ty, p.tx) });
    }
    if (p.curv < 0.0032 && i % 11 === 0) {
      const side = (i / 11) % 2 === 0 ? 1 : -1;
      const off = halfWidth + 7.2;
      const bx = p.x + p.nx * off * side;
      const by = p.y + p.ny * off * side;
      if (onRoad(track, bx, by, halfWidth + 5)) {
        banners.push({
          x: bx, y: by,
          ang: Math.atan2(p.ty, p.tx),
          hue: Math.round(rand(i * 3.1) * 3) % 3,
          text: ['TIDELINE', 'COASTAL 500', 'TIDE'][Math.round(rand(i * 2.3) * 2.4) % 3],
        });
      }
    }
    if (p.curv < 0.0042 && i % 19 === 0) {
      lamps.push({ x: p.x + p.nx * (halfWidth + 2.7), y: p.y + p.ny * (halfWidth + 2.7) });
    }
  }

  // Grandstands: two, flanking the start straight where a crowd would actually stand.
  // ALL on the land side (+nx = infield) so the crowd sits on grass, never in the sea.
  [0.035, 0.075].forEach((frac, k) => {
    const i = Math.floor(frac * N) % N;
    const p = track.points[i];
    stands.push({
      x: p.x + p.nx * (halfWidth + 9),
      y: p.y + p.ny * (halfWidth + 9),
      ang: Math.atan2(p.ty, p.tx),
      len: 34,
      rows: 5,
    });
  });

  // Extra beach grandstands: start straight + seaside straight, land side.
  [0.015, 0.055, 0.095, 0.70, 0.78, 0.86, 0.97].forEach((frac) => {
    const i = Math.floor(frac * N) % N;
    const p = track.points[i];
    stands.push({
      x: p.x + p.nx * (halfWidth + 9),
      y: p.y + p.ny * (halfWidth + 9),
      ang: Math.atan2(p.ty, p.tx),
      len: 34,
      rows: 5,
    });
  });

  // Palms: ALL on the land side (+nx = infield). The sea is on -nx, so no palm
  // is ever placed there. On the grass near the road, clearly on land.
  for (let n = 0; n < 220; n += 1) {
    const i = Math.floor(rand(n * 7.7 + 1) * N);
    const p = track.points[i];
    const spread = 5 + rand(n * 5.9) * 26;
    const x = p.x + p.nx * (halfWidth + spread);
    const y = p.y + p.ny * (halfWidth + spread);
    if (onRoad(track, x, y, halfWidth + 7.5)) continue;
    palms.push({ x, y, h: 7 + rand(n * 2.7 + 3) * 6.5, lean: (rand(n * 9.1 + 4) - 0.5) * 0.5, phase: rand(n * 4.4 + 5) * 6.28 });
  }

  // Fish-farm karamba (floating cages) in the calm sea. NEVER a house in the sea.
  // Sea side is -nx (exterior), well beyond the shoreline, at calm fracs far
  // from the wave zone and the bridge channel.
  [0.05, 0.12, 0.20, 0.28, 0.80, 0.88, 0.95].forEach((frac, k) => {
    const i = Math.floor(frac * N) % N;
    const p = track.points[i];
    const off = halfWidth + 20 + rand(k * 13.7 + 41) * 18;
    const x = p.x - p.nx * off;
    const y = p.y - p.ny * off;
    karamba.push({ x, y, ang: Math.atan2(p.ty, p.tx) + (rand(k * 7.3 + 42) - 0.5) * 0.6, size: 8 + rand(k * 3.1 + 43) * 3 });
  });

  // Coastal rocks IN THE SEA: just beyond the shoreline (coast.inner is the large
  // loop on the sea side), so they read as rocks in shallow water, never on land.
  for (let n = 0; n < 120; n += 1) {
    const idx = Math.floor(rand(n * 6.1 + 12) * coast.outer.length);
    const a = coast.outer[idx], b = coast.inner[idx];
    let dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    const d = 2 + rand(n * 3.7 + 13) * 10;
    const x = b.x + dx * d;
    const y = b.y + dy * d;
    if (onRoad(track, x, y, halfWidth + 3.2)) continue;
    rocks.push({ x, y, r: 1.8 + rand(n * 8.3 + 14) * 3.8, tone: rand(n * 1.7 + 15) });
  }

  // Vegetation inland.
  for (let n = 0; n < 190; n += 1) {
    const i = Math.floor(rand(n * 12.1 + 16) * N);
    const p = track.points[i];
    const off = halfWidth + 7 + rand(n * 4.3 + 17) * 42;
    const x = p.x + p.nx * off;
    const y = p.y + p.ny * off;
    if (onRoad(track, x, y, halfWidth + 3.4)) continue;
    bushes.push({ x, y, r: 1.6 + rand(n * 5.5 + 18) * 2.6, tone: rand(n * 7.3 + 19) });
  }

  // Warning boards before the three hard corners.
  ['seaside-hairpin', 'flood-corner', 'lighthouse-turn'].forEach((id) => {
    const sec = track.sections.find((s) => s.id === id);
    if (!sec) return;
    const i = (Math.floor((sec.fromDist / track.length) * N) - 5 + N) % N;
    const p = track.points[i];
    signs.push({ x: p.x + p.nx * (halfWidth + 2.4), y: p.y + p.ny * (halfWidth + 2.4), kind: id });
  });

  // A few moored boats out past the shoreline (in the sea, -nx = exterior).
  for (let n = 0; n < 7; n += 1) {
    const idx = Math.floor(rand(n * 9.4 + 21) * coast.outer.length);
    const p = coast.outer[idx];
    const q = coast.inner[idx];
    const dx = q.x - p.x, dy = q.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    boats.push({ x: q.x + (dx / len) * (8 + n * 2), y: q.y + (dy / len) * (8 + n * 2), ang: rand(n * 4.7 + 22) * 6.28, len: 6 + rand(n * 2.3 + 23) * 4 });
  }

  // Beach dressing: parasols, sun loungers and driftwood on the sand strip, clustered where the
  // shoreline is wide enough. Purely visual, but it turns a bare verge into a beach.
  const beach = [];
  for (let n = 0; n < 22; n += 1) {
    const i = Math.floor(rand(n * 6.7 + 31) * N);
    const p = track.points[i];
    const ci = Math.min(coast.outer.length - 1, Math.floor(i / 2));
    const cp = coast.outer[ci];
    const tp = track.points[Math.min(N - 1, ci * 2)];
    const margin = Math.hypot(cp.x - tp.x, cp.y - tp.y);
    if (margin < 14) continue;
    const off = halfWidth + 4.5 + rand(n * 3.1 + 32) * Math.max(2, margin - halfWidth - 6);
    const x = p.x + p.nx * off;
    const y = p.y + p.ny * off;
    if (onRoad(track, x, y, halfWidth + 3)) continue;
    beach.push({
      x, y,
      kind: n % 3 === 0 ? 'parasol' : (n % 3 === 1 ? 'lounger' : 'log'),
      hue: n % 4,
      ang: rand(n * 1.9 + 33) * 6.28,
    });
  }

  // Extra beach dressing near the start straight and seaside straight.
  [0.01, 0.03, 0.05, 0.07, 0.09, 0.72, 0.76, 0.80, 0.84].forEach((frac, k) => {
    const i = Math.floor(frac * N) % N;
    const p = track.points[i];
    const off = halfWidth + 5 + (k % 3) * 2.5;
    const x = p.x + p.nx * off;
    const y = p.y + p.ny * off;
    if (onRoad(track, x, y, halfWidth + 3)) return;
    beach.push({ x, y, kind: k % 3 === 0 ? "parasol" : (k % 3 === 1 ? "lounger" : "log"), hue: k % 4, ang: (k * 1.3) % 6.28 });
  });

  return { palms, houses, rocks, banners, posts, bushes, signs, lamps, boats, stands, beach, karamba };
}

function curvatureSide(track, i) {
  const a = track.points[(i - 4 + track.count) % track.count];
  const b = track.points[(i + 4) % track.count];
  let d = Math.atan2(b.ty, b.tx) - Math.atan2(a.ty, a.tx);
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d > 0 ? -1 : 1;
}

function onRoad(track, x, y, radius) {
  const stepn = Math.max(1, Math.floor(track.count / 140));
  const r2 = radius * radius;
  for (let i = 0; i < track.count; i += stepn) {
    const p = track.points[i];
    const dx = p.x - x, dy = p.y - y;
    if (dx * dx + dy * dy < r2) return true;
  }
  return false;
}
