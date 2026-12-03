// HUD binding: the DOM panels in index.html are written once and only their text/width values
// change per frame. Nothing here draws into the game canvas, so the track is never covered.

import { drawMinimap } from './minimap.js';

export function makeHud(doc) {
  const $ = (id) => doc.getElementById(id);
  return {
    pos: $('hudPos'),
    lap: $('hudLap'),
    timer: $('hudTimer'),
    cpStrip: $('hudCpStrip'),
    tide: $('hudTide'),
    tideDot: $('hudTideDot'),
    tideFill: $('hudTideFill'),
    tideNext: $('hudTideNext'),
    forecast: $('hudForecast'),
    tideTime: $('hudTideTime'),
    speed: $('hudSpeed'),
    gear: $('hudGear'),
    needle: $('hudNeedle'),
    arc: $('hudArc'),
    ticks: $('hudTicks'),
    dialLabels: $('hudDialLabels'),
    drift: $('hudDrift'),
    driftV: $('hudDriftV'),
    boost: $('hudBoost'),
    boostV: $('hudBoostV'),
    nos: $('hudNos'),
    nosV: $('hudNosV'),
    nosState: $('hudNosState'),
    surface: $('hudSurface'),
    grip: $('hudGrip'),
    gripFill: $('hudGripFill'),
    draft: $('hudDraft'),
    sector: $('hudSector'),
    toast: $('toast'),
    pauseLayer: $('pauseLayer'),
    minimap: $('minimap'),
    _cpCount: -1,
    _toastAt: -1,
    _last: {},
  };
}

function set(el, v) {
  if (el && el.textContent !== v) el.textContent = v;
}
function width(el, pct) {
  if (el) el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
}

/* ---- analog half-circle dial: built once, 180° arc, ticks along the top half ---- */
const DIAL_MAX = 250;   // km/h at full deflection (car top speed ≈ 245)
const DIAL_CX = 100;
const DIAL_CY = 100;

function polar(deg, r) {
  const a = (deg * Math.PI) / 180;
  return { x: DIAL_CX + r * Math.cos(a), y: DIAL_CY + r * Math.sin(a) };
}

function buildDial(hud) {
  if (!hud.ticks || hud.ticks.childElementCount) return;
  const NS = 'http://www.w3.org/2000/svg';
  const STEP = 10; // km/h per minor tick
  for (let v = 0; v <= DIAL_MAX; v += STEP) {
    const deg = -180 + (v / DIAL_MAX) * 180;
    const major = v % 50 === 0;
    const inner = major ? 64 : 71;
    const p1 = polar(deg, inner);
    const p2 = polar(deg, 78);
    const line = document.createElementNS(NS, 'line');
    line.setAttribute('x1', p1.x.toFixed(2));
    line.setAttribute('y1', p1.y.toFixed(2));
    line.setAttribute('x2', p2.x.toFixed(2));
    line.setAttribute('y2', p2.y.toFixed(2));
    line.setAttribute('stroke-width', major ? 1.7 : 1);
    if (major) line.setAttribute('class', 'major');
    hud.ticks.appendChild(line);

    if (major && hud.dialLabels && v > 0 && v < DIAL_MAX) {
      const lp = polar(deg, 50);
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', lp.x.toFixed(2));
      t.setAttribute('y', (lp.y + 3).toFixed(2));
      t.textContent = String(v);
      hud.dialLabels.appendChild(t);
    }
  }
}

function speedColor(kmh) {
  if (kmh < 70) return "#ffd45c";
  if (kmh < 120) return "#ffb03a";
  if (kmh < 170) return "#ff7a2e";
  if (kmh < 210) return "#ff4a2e";
  if (kmh < 235) return "#e81e1e";
  return "#b30a1a";
}

function updateDial(hud, kmh) {
  const f = Math.max(0, Math.min(1, kmh / DIAL_MAX));
  if (hud.needle) hud.needle.setAttribute('transform', `rotate(${(-90 + f * 180).toFixed(2)} ${DIAL_CX} ${DIAL_CY})`);
  if (hud.arc) hud.arc.setAttribute('stroke-dasharray', `${(f * 100).toFixed(2)} 100`);
  const col = speedColor(kmh);
  if (hud.arc) hud.arc.style.stroke = col;
  if (hud.needle) {
    const np = hud.needle.querySelector('.needle');
    if (np) np.style.fill = col;
  }
  if (hud.speed) hud.speed.style.color = col;
}

export function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

export function fmtClock(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec - m * 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function showToast(hud, text, now) {
  if (!hud.toast) return;
  hud.toast.textContent = text;
  hud.toast.classList.add('show');
  hud._toastAt = now;
}

export function updateHud(hud, snap, now) {
  buildDial(hud);
  set(hud.pos, String(snap.position));
  set(hud.lap, String(snap.lap));
  set(hud.timer, fmtTime(snap.time));

  // checkpoint pips: build once, toggle classes
  if (hud._cpCount !== snap.cpTotal) {
    hud.cpStrip.innerHTML = '';
    for (let i = 0; i < snap.cpTotal; i += 1) hud.cpStrip.appendChild(document.createElement('i'));
    hud._cpCount = snap.cpTotal;
  }
  const pips = hud.cpStrip.children;
  for (let i = 0; i < pips.length; i += 1) {
    const on = i < snap.cpPassed;
    if (pips[i].classList.contains('on') !== on) pips[i].classList.toggle('on', on);
  }

  set(hud.tide, snap.tide.phase);
  set(hud.forecast, snap.tide.forecast);
  set(hud.tideTime, fmtClock(snap.tide.timeLeft));
  if (hud.tideFill) hud.tideFill.style.height = `${Math.max(4, Math.min(100, snap.tide.progress * 100))}%`;
  if (hud.tideFill) {
    hud.tideFill.style.background = snap.tide.id === 'high'
      ? 'linear-gradient(180deg,#ffb9a6,#ff6a4d 70%,#a83a22)'
      : 'linear-gradient(180deg,#8fe8ff,#1b7fb0 70%,#0d5b81)';
  }

  set(hud.speed, String(Math.round(snap.kmh)));
  set(hud.gear, snap.gear);
  updateDial(hud, snap.kmh);
  width(hud.drift, snap.driftPct);
  set(hud.driftV, String(Math.round(snap.driftScore)));
  width(hud.boost, snap.boostPct);
  set(hud.boostV, `${Math.round(snap.boostPct)}%`);
  width(hud.nos, snap.nosPct || 0);
  set(hud.nosV, `${Math.round(snap.nosPct || 0)}%`);
  set(hud.nosState, snap.nosActive ? "NOS AKTIF" : (snap.nosReady ? "NOS SIAP [N]" : "NOS KOSONG"));
  if (hud.nosState) {
    hud.nosState.classList.toggle("on", !!snap.nosActive);
    hud.nosState.classList.toggle("ready", !!snap.nosReady && !snap.nosActive);
  }

  set(hud.surface, snap.surface);
  set(hud.grip, snap.grip.toFixed(2));
  width(hud.gripFill, snap.grip * 100);
  if (hud.gripFill) hud.gripFill.style.background = snap.grip < 0.6
    ? 'linear-gradient(90deg,#ff6a4d,#ffb44a)' : 'linear-gradient(90deg,#2ec9c6,#9ff4ea)';

  set(hud.draft, snap.drafting ? 'DRAFTING +' : 'DRAFT —');
  if (hud.draft) hud.draft.classList.toggle('on', !!snap.drafting);
  set(hud.sector, snap.sector);

  if (hud._toastAt > 0 && now - hud._toastAt > 1700) {
    hud.toast.classList.remove('show');
    hud._toastAt = -1;
  }
}

export function updateMinimapPanel(hud, mini, track, cars, playerId) {
  const g = hud.minimap.getContext('2d');
  drawMinimap(g, mini, track, cars, playerId);
}
