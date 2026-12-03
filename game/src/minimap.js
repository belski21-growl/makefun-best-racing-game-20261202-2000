// Mini track map: the circuit drawn once into an offscreen canvas at load, then one blit per
// frame plus moving dots. Keeps the HUD cheap and the map crisp.

import { PALETTE as P } from './config.js';

export function buildMinimap(track, w, h) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  const b = track.bounds;
  const pad = 16;
  const sx = (w - pad * 2) / b.w;
  const sy = (h - pad * 2) / b.h;
  const s = Math.min(sx, sy);
  const ox = pad + ((w - pad * 2) - b.w * s) / 2;
  const oy = pad + ((h - pad * 2) - b.h * s) / 2;
  const map = (x, y) => ({ x: ox + (x - b.minX) * s, y: oy + (y - b.minY) * s });

  // Circuit shadow, then the road ribbon, then a bright centre line.
  g.lineJoin = 'round';
  g.lineCap = 'round';

  const pts = [];
  for (let i = 0; i < track.count; i += 2) {
    const p = track.points[i];
    pts.push(map(p.x, p.y));
  }
  pts.push(pts[0]);

  const ribbon = (width, col) => {
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) g.lineTo(pts[i].x, pts[i].y);
    g.strokeStyle = col;
    g.lineWidth = width;
    g.stroke();
  };

  ribbon(9, 'rgba(3,14,20,0.75)');
  ribbon(6.4, 'rgba(120,190,200,0.32)');
  ribbon(2.6, '#cfeeea');

  // Start/finish tick.
  const s0 = map(track.points[0].x, track.points[0].y);
  g.fillStyle = P.gold;
  g.fillRect(s0.x - 3.5, s0.y - 3.5, 7, 7);

  // Checkpoint ticks.
  for (let i = 0; i < 4; i += 1) {
    const idx = Math.round((0.22 + i * 0.19) * track.count) % track.count;
    const p = map(track.points[idx].x, track.points[idx].y);
    g.fillStyle = 'rgba(75,227,224,0.85)';
    g.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
  }

  // Lighthouse marker.
  const lh = map(604, 522);
  g.fillStyle = '#ffb44a';
  g.beginPath(); g.arc(lh.x, lh.y, 2.6, 0, 6.2832); g.fill();

  return { canvas: cv, map, scale: s };
}

export function drawMinimap(ctx, mini, track, cars, playerId) {
  ctx.clearRect(0, 0, mini.canvas.width, mini.canvas.height);
  ctx.drawImage(mini.canvas, 0, 0);

  for (const c of cars) {
    const p = mini.map(c.x, c.y);
    const isPlayer = c.id === playerId;
    ctx.beginPath();
    ctx.arc(p.x, p.y, isPlayer ? 5 : 3.6, 0, 6.2832);
    ctx.fillStyle = isPlayer ? '#ffffff' : c.paint;
    ctx.fill();
    ctx.lineWidth = isPlayer ? 2 : 1;
    ctx.strokeStyle = isPlayer ? '#ffb44a' : 'rgba(6,20,26,0.85)';
    ctx.stroke();
  }
}
