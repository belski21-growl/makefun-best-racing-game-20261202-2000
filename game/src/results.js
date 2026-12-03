// RESULTS SCREEN — Gate 3.
//
// A self-contained overlay module: it builds its own DOM (no index.html or CSS changes needed)
// and reads nothing but the race state from lap-manager.js. Restart is immediate: the overlay
// calls the registered handler and hides itself in the same frame.
//
// INTEGRATION HOOK — TWO ways, pick one:
//
//  A. ZERO-TOUCH (works with main.js untouched): import this module anywhere in the boot path,
//     e.g. one line at the top of main.js:   import './results.js';
//     The module auto-mounts on load, listens to lap-manager's race-end event, and derives
//     restart from the DOM: it dispatches the game's own reset key ('r') so the existing
//     resetRace() runs unmodified.
//
//  B. EXPLICIT (preferred if main.js is yours to edit):
//     import { makeResults } from './results.js';
//     const results = makeResults(document);
//     results.onRestart(() => resetRace());        // your existing reset
//     results.update(race);                        // once per frame (no-op until race.ended)
//
// Controls: ENTER / SPACE restart, ESC closes the overlay without restarting.
// `finishHud(doc, 6, 3)` also fixes the HUD's x/3 and x/6 denominators if wanted.

import {
  raceTable, raceSummary, onRaceEnd, onRaceReset, lastRace, resetRaceState,
} from './lap-manager.js';
import { fmtTime } from './hud.js';
import { burstConfetti } from './confetti.js';

const CSS = `
.tdl-results{position:absolute;inset:0;display:none;z-index:60;align-items:center;justify-content:center;
  background:radial-gradient(circle at 50% 42%,rgba(6,26,34,.42),rgba(3,12,17,.68));
  font-family:"URW Gothic","DejaVu Sans",system-ui,sans-serif;color:#e9f6f4;
  -webkit-font-smoothing:antialiased}
.tdl-results.show{display:flex;animation:tdlFade .18s ease-out}
@keyframes tdlFade{from{opacity:0}to{opacity:1}}
.tdl-card{width:760px;max-width:calc(100% - 48px);padding:22px 26px 18px;border-radius:4px;
  background:linear-gradient(180deg,rgba(18,48,61,.92) 0%,rgba(10,30,38,.92) 100%);
  border:1px solid rgba(75,227,224,.28);
  box-shadow:0 24px 70px rgba(0,0,0,.62),inset 0 1px 0 rgba(255,255,255,.06)}
.tdl-head{display:flex;align-items:flex-end;justify-content:space-between;padding-bottom:12px;
  border-bottom:2px solid rgba(75,227,224,.22)}
.tdl-kicker{font-size:11px;letter-spacing:.34em;color:#4be3e0;text-transform:uppercase}
.tdl-title{font-size:38px;line-height:.98;font-weight:800;letter-spacing:.05em;margin:4px 0 0}
.tdl-sub{font-size:12px;letter-spacing:.16em;color:#8fb3b8;text-align:right;line-height:1.7}
.tdl-sub b{color:#ffb44a;font-weight:700}
.tdl-rows{margin-top:12px}
.tdl-row{display:grid;grid-template-columns:44px 1fr 88px 88px 84px;align-items:center;
  gap:10px;padding:7px 8px;border-radius:3px;font-size:15px;letter-spacing:.06em}
.tdl-row+.tdl-row{margin-top:2px}
.tdl-row.hdr{font-size:10px;letter-spacing:.22em;color:#6d9199;padding-top:2px;padding-bottom:4px}
.tdl-row.you{background:rgba(255,180,74,.11);box-shadow:inset 0 0 0 1px rgba(255,180,74,.3)}
.tdl-row.p1 .tdl-pos{color:#ffb44a}
.tdl-pos{font-size:20px;font-weight:800;font-variant-numeric:tabular-nums;color:#cfe9e6}
.tdl-drv{display:flex;align-items:center;gap:9px;overflow:hidden;white-space:nowrap}
.tdl-chip{width:18px;height:24px;border-radius:3px;flex:0 0 auto;box-shadow:inset 0 0 0 1px rgba(0,0,0,.4),0 0 0 2px #ffffff}
.tdl-num{font-size:11px;color:#7f9ea4;font-variant-numeric:tabular-nums;width:16px;text-align:right}
.tdl-t{font-variant-numeric:tabular-nums;font-size:14px;color:#d9eeeb}
.tdl-t small{color:#7f9ea4;font-size:10px;letter-spacing:.14em}
.tdl-run{color:#7f9ea4}
.tdl-foot{display:flex;align-items:center;justify-content:space-between;margin-top:16px;
  padding-top:12px;border-top:1px solid rgba(255,255,255,.10);font-size:11px;letter-spacing:.16em;color:#8fb3b8}
.tdl-btn{font:inherit;font-size:12px;letter-spacing:.2em;font-weight:700;color:#04141b;
  background:linear-gradient(180deg,#6ff0e6,#2ec9c6);border:0;border-radius:3px;
  padding:10px 20px;cursor:pointer;text-transform:uppercase}
.tdl-btn:hover{filter:brightness(1.1)}
.tdl-btn:active{transform:translateY(1px)}
.tdl-hint{display:flex;gap:16px;align-items:center}
.tdl-key{display:inline-block;padding:2px 7px;border-radius:2px;background:rgba(255,255,255,.10);
  color:#cfe9e6;font-size:10px;letter-spacing:.12em}
`;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function fmtGap(g) {
  if (g === null || g === undefined) return '—';
  if (g <= 0) return 'LEADER';
  return `+${g.toFixed(2)}`;
}

export function makeResults(doc) {
  if (!doc.getElementById('tdlResultsCss')) {
    const st = doc.createElement('style');
    st.id = 'tdlResultsCss';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }

  const root = doc.createElement('div');
  root.className = 'tdl-results';
  root.id = 'tdlResults';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Race results');
  root.innerHTML = `
    <div class="tdl-card">
      <div class="tdl-head">
        <div>
          <div class="tdl-kicker" id="tdlResKicker">RACE COMPLETE</div>
          <h2 class="tdl-title" id="tdlResTitle">FINISH</h2>
        </div>
        <div class="tdl-sub" id="tdlResSub"></div>
      </div>
      <div class="tdl-rows" id="tdlResRows"></div>
      <div class="tdl-foot">
        <span class="tdl-hint">
          <span><span class="tdl-key">ENTER</span> RESTART</span>
          <span><span class="tdl-key">ESC</span> CLOSE</span>
        </span>
        <button class="tdl-btn" id="tdlResRestart" type="button">RACE AGAIN</button>
      </div>
    </div>`;
  const host = doc.getElementById('stage') || doc.body;
  host.appendChild(root);

  const elTitle = root.querySelector('#tdlResTitle');
  const elKicker = root.querySelector('#tdlResKicker');
  const elSub = root.querySelector('#tdlResSub');
  const elRows = root.querySelector('#tdlResRows');
  const elBtn = root.querySelector('#tdlResRestart');

  let restartFn = null;
  let open = false;
  let shownFor = -1;          // race.time the overlay was built at, so we rebuild once

  const api = {
    isOpen: () => open,

    /** Register what "restart" means. The overlay calls it and closes immediately. */
    onRestart(fn) { restartFn = fn; return api; },

    show(race) { render(race); open = true; root.classList.add('show'); burstConfetti(doc); return api; },

    hide() { open = false; root.classList.remove('show'); return api; },

    restart() {
      api.hide();
      if (restartFn) restartFn();
      return api;
    },

    /** Call every frame. Opens itself the moment the race ends; otherwise does nothing. */
    update(race) {
      if (!race) return api;
      if (race.ended) {
        if (!open || shownFor !== race.time) {
          render(race);
          shownFor = race.time;
          const wasOpen = open;
          open = true;
          root.classList.add('show');
          if (!wasOpen) burstConfetti(doc);
        }
      } else if (open) {
        api.hide();
        shownFor = -1;
      }
      return api;
    },

    /** Force a rebuild while open (e.g. a car finishes during the grace window). */
    render(race) { render(race); return api; },
  };

  function render(race) {
    const sum = raceSummary(race);
    const rows = raceTable(race);
    const you = rows.find((r) => r.isPlayer);
    const pos = you ? you.position : sum.field;
    const total = sum.field;

    elKicker.textContent = race.ended ? 'RACE COMPLETE' : 'PROVISIONAL';
    elTitle.textContent = pos === 1 ? 'VICTORY' : `${ordinal(pos)} PLACE`;
    elTitle.style.color = pos === 1 ? '#ffb44a' : '#e9f6f4';

    elSub.innerHTML = [
      `POSITION <b>${pos}/${total}</b>`,
      `RACE TIME <b>${fmtTime(you ? you.time : sum.time)}</b>`,
      `BEST LAP <b>${you && you.bestLap ? fmtTime(you.bestLap) : '—'}</b>`,
      `${sum.totalLaps} LAPS · ${sum.finishers} FINISHED`,
    ].join('<br>');

    const head = `<div class="tdl-row hdr"><span>POS</span><span>DRIVER</span><span>TOTAL</span><span>GAP</span><span>BEST LAP</span></div>`;
    const body = rows.map((r) => {
      const cls = ['tdl-row'];
      if (r.isPlayer) cls.push('you');
      if (r.position === 1) cls.push('p1');
      const time = r.finished ? fmtTime(r.time) : `<span class="tdl-run">${r.laps}/${r.totalLaps} LAPS</span>`;
      const gap = r.finished ? fmtGap(r.gap) : `<span class="tdl-run">RUNNING</span>`;
      return `<div class="${cls.join(' ')}">
        <span class="tdl-pos">${r.position}</span>
        <span class="tdl-drv"><i class="tdl-chip" style="background:${esc(r.paint)}"></i>
          <span class="tdl-num">${r.number ? esc(r.number) : '·'}</span>${esc(r.name)}</span>
        <span class="tdl-t">${time}</span>
        <span class="tdl-t">${gap}</span>
        <span class="tdl-t">${r.bestLap ? fmtTime(r.bestLap) : '—'}</span>
      </div>`;
    }).join('');
    elRows.innerHTML = head + body;
  }

  function ordinal(n) {
    const s = ['TH', 'ST', 'ND', 'RD'];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  elBtn.addEventListener('click', () => api.restart());

  const keyMode = { capture: true };
  const onKey = (e) => {
    if (!open) return;
    const k = e.key;
    if (k === 'Enter' || k === ' ' || k === 'Spacebar') {
      e.preventDefault(); e.stopPropagation();
      api.restart();
    } else if (k === 'Escape' || k === 'Esc') {
      e.preventDefault(); e.stopPropagation();
      api.hide();
    }
  };
  doc.addEventListener('keydown', onKey, keyMode);

  return api;
}

/**
 * Optional boot helper: make the HUD's hard-coded denominators match the real field size.
 * Pass the field length (6) and lap count (3).
 */
export function finishHud(doc, field = 6, laps = 3) {
  const posDen = doc.querySelector('.pos-den');
  if (posDen) posDen.textContent = `/${field}`;
  const lapDen = doc.querySelector('.lap-den');
  if (lapDen) lapDen.textContent = `/${laps}`;
}

/**
 * Auto-mount: build the overlay, listen to lap-manager's race-end event, and restart by
 * replaying the game's own reset key so the existing resetRace() runs unmodified.
 * Returns the results controller.
 */
export function mountResults(doc) {
  if (doc.__tdlResults) return doc.__tdlResults;
  const res = makeResults(doc);
  res.onRestart(() => {
    // Clear the race record first: the game's own reset does not touch `race.ended`, and a
    // stale `ended = true` would pop the overlay straight back up.
    const race = lastRace();
    if (race) resetRaceState(race);
    // Then replay the game's reset key so main.js's resetRace() re-grids the field.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', key: 'r', bubbles: true }));
    doc.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', key: 'r', bubbles: true }));
  });
  onRaceEnd((race) => res.update(race));
  onRaceReset(() => res.hide());
  doc.__tdlResults = res;
  // Catch a race that already ended before this module loaded (module import order).
  const r = lastRace();
  if (r && r.ended) res.update(r);

  // Self-healing restart detection: main.js's resetRace() puts every car back at lap 0 and
  // zeroes its own timer but never clears `race.ended`. If the race reads ended while the field
  // has clearly been re-gridded, clear the record and drop the overlay. This keeps restart
  // instant even with main.js untouched, and it never fires while a real race is running.
  const watch = doc.defaultView || window;
  // A restart key press clears the record in the same frame the game re-grids the field.
  const onResetKey = (e) => {
    if (e.code !== 'KeyR') return;
    const race = lastRace();
    if (race && race.ended) { resetRaceState(race); res.hide(); }
  };
  watch.addEventListener('keydown', onResetKey, true);
  watch.setInterval(() => {
    const race = lastRace();
    if (!race || !race.ended) return;
    const regridded = race.cars.every((c) => c.progress && c.progress.lap === 0);
    if (regridded && race.cars.every((c) => Math.hypot(c.px - c.x, c.py - c.y) < 6)) {
      resetRaceState(race);
      res.hide();
    }
  }, 250);
  return res;
}

if (typeof document !== 'undefined') {
  const boot = () => { try { mountResults(document); finishHud(document, 6, 3); } catch { /* never block boot */ } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
}
