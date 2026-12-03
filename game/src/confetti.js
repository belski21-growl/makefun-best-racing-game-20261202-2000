// CONFETTI — celebration burst when the race ends (results screen).
// Self-contained canvas overlay (no index.html or CSS changes needed).
// burstConfetti(doc, durationMs): ~160 colorful pieces fall + spin from the top
// of the screen for ~6s, then the canvas removes itself. Ignored while a burst
// is already running, so the results overlay cannot double-fire it.

const COLORS = ["#ff5a3c", "#ffd94d", "#2fa39e", "#2f8fd6", "#e84393", "#f4f4ee", "#7a4fd0", "#ff9f1c"];

let activeBurst = null;

export function burstConfetti(doc, durationMs) {
  if (activeBurst) return activeBurst;
  const host = doc.getElementById("stage") || doc.body;
  const W = host.clientWidth || 1280;
  const H = host.clientHeight || 720;
  const cv = doc.createElement("canvas");
  cv.width = W;
  cv.height = H;
  cv.style.cssText = "position:absolute;inset:0;z-index:65;pointer-events:none";
  host.appendChild(cv);
  const ctx = cv.getContext("2d");
  const dur = durationMs || 6000;
  const pieces = [];
  for (let i = 0; i < 160; i += 1) {
    pieces.push({
      x: Math.random() * W,
      y: -20 - Math.random() * 140,
      vx: (Math.random() - 0.5) * 60,
      vy: 140 + Math.random() * 180,
      w: 6 + Math.random() * 7,
      h: 8 + Math.random() * 8,
      rot: Math.random() * 6.2832,
      vr: (Math.random() - 0.5) * 10,
      color: COLORS[i % COLORS.length],
      sway: 30 + Math.random() * 50,
      phase: Math.random() * 6.2832,
      circle: Math.random() < 0.25,
    });
  }
  const t0 = performance.now();
  let raf = 0;
  let last = t0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const el = (now - t0) / 1000;
    ctx.clearRect(0, 0, W, H);
    for (const p of pieces) {
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(el * 2 + p.phase) * p.sway) * dt;
      p.rot += p.vr * dt;
      if (p.y > H + 24) {
        p.y = -20 - Math.random() * 60;
        p.x = Math.random() * W;
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.circle) {
        ctx.beginPath();
        ctx.arc(0, 0, p.w * 0.5, 0, 6.2832);
        ctx.fill();
      } else {
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      ctx.restore();
    }
    if (now - t0 < dur) {
      raf = requestAnimationFrame(frame);
    } else {
      cancelAnimationFrame(raf);
      if (cv.parentNode) cv.parentNode.removeChild(cv);
      activeBurst = null;
    }
  }
  activeBurst = { stop() { cancelAnimationFrame(raf); if (cv.parentNode) cv.parentNode.removeChild(cv); activeBurst = null; } };
  raf = requestAnimationFrame(frame);
  return activeBurst;
}

export function confettiActive() { return !!activeBurst; }
