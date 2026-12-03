// NOS (Nitrous Oxide System): a second boost source, filled by collecting
// yellow NOS bottles on the track, fired with the N key. Independent from
// the drift-charge boost: NOS adds its own thrust and its own top-speed
// overshoot (1.22x), and drains only while active.
export const NOS = {
  max: 100,
  perPickup: 34,
  burn: 30,
  thrust: 26,
  overspeed: 1.22,
  respawn: 12,
  pickupRadius: 3.5,
};
export function makeNos() {
  return { charge: 0, active: false };
}
export function resetNos(nos) {
  nos.charge = 0;
  nos.active = false;
}
export function makePickups(track) {
  const fracs = [0.10, 0.35, 0.60, 0.85];
  return fracs.map((f) => {
    const d = f * track.length;
    let best = track.points[0];
    for (const p of track.points) {
      if (Math.abs(p.dist - d) < Math.abs(best.dist - d)) best = p;
    }
    return { x: best.x, y: best.y, taken: false, timer: 0 };
  });
}
export function resetPickups(pickups) {
  for (const b of pickups) { b.taken = false; b.timer = 0; }
}
export function updatePickups(pickups, player, nos, dt) {
  for (const b of pickups) {
    if (b.taken) {
      b.timer -= dt;
      if (b.timer <= 0) { b.taken = false; b.timer = 0; }
      continue;
    }
    const dx = player.x - b.x, dy = player.y - b.y;
    if (dx * dx + dy * dy < NOS.pickupRadius * NOS.pickupRadius) {
      b.taken = true;
      b.timer = NOS.respawn;
      nos.charge = Math.min(NOS.max, nos.charge + NOS.perPickup);
    }
  }
}
export function updateNos(nos, held, dt) {
  if (held && nos.charge > 0) nos.active = true;
  if (nos.active) {
    nos.charge -= NOS.burn * dt;
    if (nos.charge <= 0) { nos.charge = 0; nos.active = false; }
  }
}
export function applyNosImpulse(car, nos, dt) {
  if (!nos.active) return;
  const specTop = car.spec ? car.spec.topSpeed : 68;
  const cap = specTop * NOS.overspeed;
  const sp = Math.hypot(car.vx, car.vy);
  const fade = Math.max(0, Math.min(1, (cap - sp) / (cap - specTop)));
  const a = NOS.thrust * fade;
  car.vx += Math.cos(car.angle) * a * dt;
  car.vy += Math.sin(car.angle) * a * dt;
}

// Draw the yellow NOS bottles on the track (called from the renderer).
export function drawNosPickups(ctx, proj, pickups, t) {
  for (const b of pickups) {
    if (b.taken) continue;
    const p = proj.p(b.x, b.y, 0);
    const bob = Math.sin(t * 3 + b.x * 0.1) * proj.s(0.12);
    const pulse = 0.5 + 0.5 * Math.sin(t * 3.5 + b.x * 0.2);
    const w = proj.s(1.7), h = proj.s(2.9);
    ctx.save();
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = "rgba(255,217,77,0.22)";
    ctx.beginPath(); ctx.arc(p.x, p.y + bob, proj.s(3.2), 0, 6.2832); ctx.fill();
    ctx.fillStyle = "rgba(255,217,77,0.35)";
    ctx.beginPath(); ctx.arc(p.x, p.y + bob, proj.s(2.3), 0, 6.2832); ctx.fill();
    ctx.globalAlpha = 0.45 + pulse * 0.45;
    ctx.strokeStyle = "#ffd94d";
    ctx.lineWidth = Math.max(2, proj.s(0.28));
    ctx.beginPath(); ctx.arc(p.x, p.y + bob, proj.s(2.1 + pulse * 0.5), 0, 6.2832); ctx.stroke();
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = "rgba(6,26,34,0.55)";
    ctx.beginPath(); ctx.ellipse(p.x, p.y, proj.s(2.4), proj.s(1.2), 0, 0, 6.2832); ctx.fill();
    ctx.fillStyle = "#ffd94d";
    ctx.strokeStyle = "#7a5b00";
    ctx.lineWidth = Math.max(1.5, proj.s(0.12));
    ctx.fillRect(p.x - w / 2, p.y - h / 2 + bob, w, h);
    ctx.strokeRect(p.x - w / 2, p.y - h / 2 + bob, w, h);
    ctx.fillStyle = "#7a5b00";
    ctx.fillRect(p.x - w * 0.22, p.y - h / 2 - proj.s(0.3) + bob, w * 0.44, proj.s(0.3));
    ctx.fillStyle = "#20262a";
    ctx.font = "900 " + Math.max(10, Math.round(proj.s(0.95))) + "px \"URW Gothic\",\"DejaVu Sans\",sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("NOS", p.x, p.y + bob);
    ctx.restore();
  }
}
