// WAVE SURGE (item 10, gameplay): at high tide, waves roll across the flooded
// hairpin (the wet band, frac 0.575-0.712) and hit the road. A visible foam
// crest sweeps the zone; any car under the crest is disturbed for real:
// grip drops, the wave drags speed off, and the surge shoves the car
// sideways toward the land. Strength and frequency follow the tide level:
// no waves at low tide, strongest and most frequent at high tide.
export const WAVE_ZONE = { from: 0.55, to: 0.712, radius: 6 };
export const WAVE = {
  gripLoss: 0.45,
  drag: 8,
  push: 4,
  periodLo: 9,
  periodHi: 5,
};
export function makeWave() {
  return { t: 0, crest: WAVE_ZONE.from, strength: 0, period: WAVE.periodLo };
}
export function updateWave(wave, tideLevel, dt) {
  wave.strength = Math.max(0, Math.min(1, (tideLevel - 0.4) / 0.45));
  wave.period = WAVE.periodLo - (WAVE.periodLo - WAVE.periodHi) * wave.strength;
  wave.t += dt;
  const f = wave.period > 0 ? (wave.t % wave.period) / wave.period : 0;
  wave.crest = WAVE_ZONE.from + (WAVE_ZONE.to - WAVE_ZONE.from) * f;
}
export function waveEffectAt(wave, track, dist, idx) {
  if (!wave || wave.strength <= 0.05) return null;
  const frac = dist / track.length;
  const along = Math.abs(frac - wave.crest) * track.length;
  if (along > WAVE_ZONE.radius) return null;
  const p = track.points[idx];
  const s = wave.strength;
  return {
    strength: s,
    gripMul: 1 - WAVE.gripLoss * s,
    drag: WAVE.drag * s,
    push: WAVE.push * s,
    nx: p.nx,
    ny: p.ny,
  };
}
export function applyWaveDrag(car, wv, dt) {
  if (!wv) return;
  const sp = Math.hypot(car.vx, car.vy);
  if (sp > 0.1) {
    const ns = Math.max(0, sp - wv.drag * dt);
    car.vx *= ns / sp;
    car.vy *= ns / sp;
  }
  car.vx += -wv.nx * wv.push * dt;
  car.vy += -wv.ny * wv.push * dt;
}
export function drawWaveCrest(ctx, proj, track, wave, halfWidth, t) {
  if (!wave || wave.strength <= 0.05) return;
  const N = track.count;
  const idx = Math.floor(wave.crest * N) % N;
  const p = track.points[idx];
  const s = wave.strength;
  ctx.save();
  ctx.globalAlpha = 0.9 + 0.1 * s;
  const hw = halfWidth + 2;
  const bowAmp = 3.0 + s * 1.8;
  const faceW = 5.0 + s * 2.0;
  const segs = 18;
  const cr = [];
  for (let i = 0; i <= segs; i += 1) {
    const u = (i / segs) * 2 - 1;
    const bow = (1 - u * u) * bowAmp;
    cr.push({ x: p.x + p.nx * (u * hw + bow), y: p.y + p.ny * (u * hw + bow) });
  }
  const sc = (q, z) => proj.p(q.x, q.y, z || 0.1);
  // REALISTIC FACE (ronde 5): one smooth face with a gradient, dark at the base and
  // bright at the crest, plus a soft shadow on the water just sea-side, so the wave
  // has depth instead of flat colour strips.
  const faceEdge = cr.map((q) => sc({ x: q.x - p.nx * faceW, y: q.y - p.ny * faceW }, 0.08));
  const faceCrest = cr.map((q) => sc(q, 0.1));
  const shEdge = cr.map((q) => sc({ x: q.x - p.nx * (faceW + 2.2), y: q.y - p.ny * (faceW + 2.2) }, 0.06));
  ctx.fillStyle = 'rgba(3,26,38,0.35)';
  ctx.beginPath();
  ctx.moveTo(shEdge[0].x, shEdge[0].y);
  for (let i = 1; i < shEdge.length; i += 1) ctx.lineTo(shEdge[i].x, shEdge[i].y);
  for (let i = faceEdge.length - 1; i >= 0; i -= 1) ctx.lineTo(faceEdge[i].x, faceEdge[i].y);
  ctx.closePath(); ctx.fill();
  const midE = faceEdge[Math.floor(segs / 2)];
  const midC = faceCrest[Math.floor(segs / 2)];
  const faceGrad = ctx.createLinearGradient(midE.x, midE.y, midC.x, midC.y);
  faceGrad.addColorStop(0, 'rgba(8,62,80,0.92)');
  faceGrad.addColorStop(0.55, 'rgba(13,110,128,0.9)');
  faceGrad.addColorStop(1, 'rgba(38,172,168,0.92)');
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.moveTo(faceEdge[0].x, faceEdge[0].y);
  for (let i = 1; i < faceEdge.length; i += 1) ctx.lineTo(faceEdge[i].x, faceEdge[i].y);
  for (let i = faceCrest.length - 1; i >= 0; i -= 1) ctx.lineTo(faceCrest[i].x, faceCrest[i].y);
  ctx.closePath(); ctx.fill();
  // ROLLING WAVE (ronde 5): the crest rises as a smoothly curved face, dark at the
  // base and bright at the lip, the profile bulging forward then curling over like a
  // real breaker. Three slices give the curve; the lip foam is soft puffs, not a hard
  // white line.
  const lipH = 1.9 + s * 1.1;
  const lean = 1.5 + s * 0.9;
  const prof = [
    { z: 0.1, lean: 0, col: 'rgba(10,84,104,0.95)' },
    { z: lipH * 0.45, lean: lean * 0.55, col: 'rgba(16,124,138,0.93)' },
    { z: lipH * 0.8, lean: lean * 0.95, col: 'rgba(34,158,160,0.92)' },
    { z: lipH, lean: lean, col: 'rgba(58,186,180,0.9)' },
  ];
  const profPts = prof.map((row) => cr.map((q) => sc({ x: q.x + p.nx * row.lean, y: q.y + p.ny * row.lean }, row.z)));
  const strip = (a, b) => {
    ctx.fillStyle = prof[b].col;
    ctx.beginPath();
    ctx.moveTo(profPts[a][0].x, profPts[a][0].y);
    for (let i = 1; i < profPts[a].length; i += 1) ctx.lineTo(profPts[a][i].x, profPts[a][i].y);
    for (let i = profPts[b].length - 1; i >= 0; i -= 1) ctx.lineTo(profPts[b][i].x, profPts[b][i].y);
    ctx.closePath(); ctx.fill();
  };
  strip(0, 1); strip(1, 2); strip(2, 3);
  const wallTop = profPts[3];
  // soft foam lip: a wide low-alpha under-glow plus irregular white puffs along the lip
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = Math.max(4, proj.s(2.2 + s * 0.6));
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(wallTop[0].x, wallTop[0].y);
  for (let i = 1; i < wallTop.length; i += 1) ctx.lineTo(wallTop[i].x, wallTop[i].y);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  for (let i = 0; i <= segs; i += 1) {
    const wob = 0.75 + 0.45 * Math.sin(i * 2.7 + t * 1.6);
    const r = Math.max(1.5, proj.s((0.7 + s * 0.45) * wob));
    const c = wallTop[i];
    ctx.beginPath(); ctx.arc(c.x, c.y - r * 0.3, r, 0, 6.2832); ctx.fill();
  }
  // foam spilling over the lip toward land: irregular blobs just past the crest
  for (let i = 0; i < 10; i += 1) {
    const u = ((i + 0.5) / 10) * 2 - 1;
    const ci = Math.max(0, Math.min(segs, Math.round(((u + 1) / 2) * segs)));
    const c = cr[ci];
    const over = 0.5 + ((i * 37) % 10) / 10 * 1.1;
    const fp = sc({ x: c.x + p.nx * (lean + over), y: c.y + p.ny * (lean + over) }, lipH - 0.4);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.85)' : 'rgba(234,250,245,0.8)';
    ctx.beginPath(); ctx.arc(fp.x, fp.y, Math.max(1.5, proj.s(0.6 + ((i * 53) % 10) / 10 * 0.9)), 0, 6.2832); ctx.fill();
  }
  // BARREL TUBES (ronde 5): filled crescents, white foam outside shading to shadowed
  // teal inside, so each curl reads as a real breaking tube, not a line spiral.
  for (const cu of [-0.55, 0, 0.55]) {
    const ci = Math.max(0, Math.min(segs, Math.round(((cu + 1) / 2) * segs)));
    const c = cr[ci];
    const R = 1.05 + s * 0.4;
    const fc = lean + R * 0.7;
    const zc = lipH + R * 0.45;
    const a0 = Math.PI * 0.98, a1 = -Math.PI * 0.42;
    const outer = [], inner = [];
    for (let k = 0; k <= 14; k += 1) {
      const th = a0 + (a1 - a0) * (k / 14);
      outer.push(sc({ x: c.x + p.nx * (fc + R * Math.cos(th)), y: c.y + p.ny * (fc + R * Math.cos(th)) }, zc + R * Math.sin(th)));
      inner.push(sc({ x: c.x + p.nx * (fc + R * 0.55 * Math.cos(th)), y: c.y + p.ny * (fc + R * 0.55 * Math.cos(th)) }, zc + R * 0.55 * Math.sin(th)));
    }
    const tubeGrad = ctx.createLinearGradient(outer[0].x, outer[0].y, inner[7].x, inner[7].y);
    tubeGrad.addColorStop(0, 'rgba(255,255,255,0.98)');
    tubeGrad.addColorStop(0.6, 'rgba(214,244,238,0.92)');
    tubeGrad.addColorStop(1, 'rgba(12,80,100,0.9)');
    ctx.fillStyle = tubeGrad;
    ctx.beginPath();
    ctx.moveTo(outer[0].x, outer[0].y);
    for (let i = 1; i < outer.length; i += 1) ctx.lineTo(outer[i].x, outer[i].y);
    for (let i = inner.length - 1; i >= 0; i -= 1) ctx.lineTo(inner[i].x, inner[i].y);
    ctx.closePath(); ctx.fill();
    const tip = outer[outer.length - 1];
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(tip.x, tip.y, Math.max(2, proj.s(0.9 + s * 0.3)), 0, 6.2832); ctx.fill();
  }
  // DEPTH (ronde 5): two softer swells rolling in behind the main crest, darker and
  // lower, so the sea reads as layered water, not one flat line.
  for (const swl of [[faceW * 1.9, 0.28], [faceW * 3.1, 0.18]]) {
    const off = swl[0], alpha = swl[1];
    const sw = cr.map((q) => sc({ x: q.x - p.nx * off, y: q.y - p.ny * off }, 0.12));
    ctx.strokeStyle = 'rgba(20,120,132,' + alpha.toFixed(2) + ')';
    ctx.lineWidth = Math.max(2, proj.s(1.4 + s * 0.5));
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sw[0].x, sw[0].y);
    for (let i = 1; i < sw.length; i += 1) ctx.lineTo(sw[i].x, sw[i].y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (alpha * 0.9).toFixed(2) + ')';
    ctx.lineWidth = Math.max(1, proj.s(0.5));
    ctx.beginPath();
    ctx.moveTo(sw[0].x, sw[0].y - proj.s(0.9));
    for (let i = 1; i < sw.length; i += 1) ctx.lineTo(sw[i].x, sw[i].y - proj.s(0.9));
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i <= segs; i += 1) {
    const u = (i / segs) * 2 - 1;
    const peak = 1 - Math.abs(u) * 0.7;
    const c = sc(cr[i], 0.15);
    ctx.beginPath(); ctx.arc(c.x, c.y, Math.max(1.5, proj.s((0.6 + s * 0.5) * peak + 0.3)), 0, 6.2832); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = Math.max(1.5, proj.s(0.4));
  for (let i = 0; i < 8; i += 1) {
    const u = ((i + 0.5) / 8) * 2 - 1;
    const bow = (1 - u * u) * bowAmp;
    const x0 = p.x + p.nx * (u * hw + bow), y0 = p.y + p.ny * (u * hw + bow);
    const drip = 1.2 + Math.sin(t * 2 + i * 2.6) * 0.5 + s * 0.8;
    const a0 = sc({ x: x0, y: y0 }, 0.15);
    const a1 = sc({ x: x0 + p.nx * drip, y: y0 + p.ny * drip }, 0.15);
    ctx.beginPath(); ctx.moveTo(a0.x, a0.y); ctx.lineTo(a1.x, a1.y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = Math.max(1.5, proj.s(0.35));
  for (let k = 0; k < 5; k += 1) {
    const off = (k - 2) * 6;
    const cx = p.x + p.tx * off, cy = p.y + p.ty * off;
    const a0 = proj.p(cx - p.nx * hw * 0.9, cy - p.ny * hw * 0.9, 0.2);
    const a1 = proj.p(cx + p.nx * hw * 0.9, cy + p.ny * hw * 0.9, 0.2);
    const mid = proj.p(cx + p.tx * 3, cy + p.ty * 3, 0.2);
    ctx.beginPath();
    ctx.moveTo(a0.x, a0.y);
    ctx.quadraticCurveTo(mid.x, mid.y - proj.s(1.5), a1.x, a1.y);
    ctx.stroke();
  }
  for (let k = 0; k < 10; k += 1) {
    const u = ((k / 9) * 2 - 1) * 0.8;
    const wob = Math.sin(t * 2.2 + k * 2.4) * 1.0 + ((k % 5) - 2) * 1.2;
    const c = proj.p(p.x + p.tx * wob + p.nx * u * hw * 0.85 - p.nx * faceW * 0.6, p.y + p.ty * wob + p.ny * u * hw * 0.85 - p.ny * faceW * 0.6, 0.15);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(c.x, c.y, Math.max(1.5, proj.s(0.7 + s * 0.4)), 0, 6.2832); ctx.fill();
  }
  ctx.restore();
}

