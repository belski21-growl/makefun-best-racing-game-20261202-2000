// CAR SELECT — coordinator-built. DOM overlay, no index.html or CSS changes needed.
// Roster of 6 cars. Each spec is physics: it is wired into stepVehicle via car.spec.
// The player picks one; the other five become rivals. Tradeoffs are real, not paint.
// Exports: ROSTER, makeCarSelect(doc, roster, opts).

import { CAR } from "./config.js";

export const ROSTER = [
  { id: "vega", name: "VEGA RYDER", model: "VEGA GT COUPE", paint: "#e8442f", trim: "#ffd479", number: "1", tag: "BALANCED", blurb: "Even everywhere. No weakness, no free speed.", spec: { ...CAR, topSpeed: 68, accel: 26, steerRate: 2.35, grip: 1.0, boost: 100 }, skill: 0.96, lane: 0, aggression: 0.7, brakeLook: 24, wander: 1.0, caution: 0.8, body: "gt" },
  { id: "ace", name: "ACE MERIDIAN", model: "ACE SPRINT GT", paint: "#2b6fd6", trim: "#9fd4ff", number: "3", tag: "TOP SPEED", blurb: "Fastest on the straight, loosest in the corners.", spec: { ...CAR, topSpeed: 74, accel: 24, steerRate: 2.05, grip: 0.92, boost: 85 }, skill: 0.99, lane: -3.2, aggression: 0.85, brakeLook: 22, wander: 1.1, caution: 0.9, body: "f1" },
  { id: "luna", name: "LUNA REEF", model: "LUNA PRECISION", paint: "#e0a12c", trim: "#ffe3a0", number: "9", tag: "PRECISE", blurb: "Metronomic line, high grip, gives up top speed.", spec: { ...CAR, topSpeed: 64, accel: 25, steerRate: 2.6, grip: 1.12, boost: 90 }, skill: 0.945, lane: 3.0, aggression: 0.55, brakeLook: 26, wander: 0.8, caution: 0.7, body: "tourer" },
  { id: "kade", name: "KADE SUTRO", model: "KADE DRIFT SPEC", paint: "#7a4fd0", trim: "#cfc2ff", number: "4", tag: "RISK TAKER", blurb: "Hardest launch and full boost, slides wide on exit.", spec: { ...CAR, topSpeed: 70, accel: 30, steerRate: 2.2, grip: 0.95, boost: 100 }, skill: 0.93, lane: -1.4, aggression: 0.95, brakeLook: 17, wander: 1.5, caution: 1.0, body: "drift" },
  { id: "mira", name: "MIRA HALO", model: "MIRA CORNER GT", paint: "#1fa98a", trim: "#a8ffe4", number: "6", tag: "CORNER KING", blurb: "Best grip in the corners, slowest on the straight.", spec: { ...CAR, topSpeed: 62, accel: 24, steerRate: 2.7, grip: 1.15, boost: 80 }, skill: 0.905, lane: 1.6, aggression: 0.6, brakeLook: 24, wander: 0.6, caution: 0.6, body: "proto" },
  { id: "rook", name: "ROOK VALE", model: "ROOK TOURER", paint: "#e84393", trim: "#ffd1e8", number: "8", tag: "DEFENSIVE", blurb: "Steady everywhere, full boost, hard to pass.", spec: { ...CAR, topSpeed: 66, accel: 27, steerRate: 2.45, grip: 1.05, boost: 100 }, skill: 0.875, lane: 0.4, aggression: 0.4, brakeLook: 30, wander: 1.0, caution: 1.1, body: "nascar" },
];

const CSS = `
.tdl-select{position:absolute;inset:0;display:none;z-index:70;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 38%,rgba(6,30,40,.82),rgba(2,10,14,.95));font-family:"URW Gothic","DejaVu Sans",system-ui,sans-serif;color:#e9f6f4;-webkit-font-smoothing:antialiased}
.tdl-select.show{display:flex}
.tdl-sel-card{width:1180px;max-width:calc(100% - 36px);padding:20px 24px 16px}
.tdl-sel-kicker{font-size:13px;letter-spacing:.28em;color:#ffb44a;font-weight:700}
.tdl-sel-title{font-size:40px;font-weight:900;letter-spacing:.07em;line-height:1.05;margin:2px 0 4px}
.tdl-sel-sub{font-size:15px;color:#b8d8d2;margin-bottom:14px}
.tdl-sel-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.tdl-sel-car{border:2px solid rgba(255,255,255,.14);border-radius:6px;padding:10px 12px 11px;background:linear-gradient(180deg,rgba(10,32,41,.92),rgba(6,20,26,.94));cursor:pointer}
.tdl-sel-car.sel{border-color:#ffb44a;box-shadow:0 0 0 1px #ffb44a,0 10px 30px rgba(0,0,0,.5)}
.tdl-sel-top{display:flex;align-items:center;gap:8px}
.tdl-sel-num{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:900;color:#08131a;flex:none}
.tdl-sel-name{font-size:17px;font-weight:900;letter-spacing:.06em}
.tdl-sel-tag{margin-left:auto;font-size:11px;font-weight:800;letter-spacing:.15em;padding:3px 7px;border-radius:3px;background:rgba(255,255,255,.12)}
.tdl-sel-model{font-size:12px;letter-spacing:.18em;color:#9fc6bd;margin:2px 0 8px}
.tdl-sel-svg{display:block;width:100%;height:84px;margin-bottom:8px}
.tdl-sel-bar{display:flex;align-items:center;gap:8px;margin:3px 0}
.tdl-sel-bar span{width:74px;font-size:11px;letter-spacing:.14em;color:#b8d8d2;flex:none}
.tdl-sel-track{flex:1;height:7px;border-radius:4px;background:rgba(255,255,255,.12);overflow:hidden}
.tdl-sel-fill{height:100%;border-radius:4px}
.tdl-sel-val{width:30px;text-align:right;font-size:12px;font-weight:800;flex:none}
.tdl-sel-blurb{font-size:12.5px;line-height:1.35;letter-spacing:.04em;color:#d7ece7;margin-top:7px;min-height:34px}
.tdl-sel-foot{display:flex;align-items:center;justify-content:space-between;margin-top:14px}
.tdl-sel-hint{font-size:13px;color:#b8d8d2}
.tdl-sel-key{border:1px solid rgba(255,255,255,.35);border-radius:3px;padding:1px 6px;font-weight:800;color:#e9f6f4}
.tdl-sel-btn{font-family:inherit;font-size:17px;font-weight:900;letter-spacing:.11em;padding:10px 26px;border-radius:4px;border:1px solid #ffb44a;background:#ffb44a;color:#241300;cursor:pointer}
`;

/** Display value 0..100 for one spec bar, computed from the physics numbers. */
function barVal(kind, spec) {
  if (kind === 0) return Math.round((spec.topSpeed / 80) * 100);
  if (kind === 1) return Math.round((spec.accel / 32) * 100);
  if (kind === 2) return Math.round(((spec.steerRate * spec.grip) / 3.2) * 100);
  return Math.round(spec.boost);
}

function carSvg(car) {
  const b = car.body || "gt";
  const P = car.paint;
  const T = car.trim;
  const N = car.number;
  const sw = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#0b0f12"/><circle cx="${cx}" cy="${cy}" r="${(r * 0.45).toFixed(1)}" fill="#4a565e"/><circle cx="${cx}" cy="${cy}" r="${(r * 0.18).toFixed(1)}" fill="#d7dee2"/>`;
  const num = (x, y, r, fs) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#ffffff" stroke="#0b0f12" stroke-width="1.5"/><text x="${x}" y="${(y + fs * 0.35).toFixed(1)}" text-anchor="middle" font-size="${fs}" font-weight="900" fill="#0b0f12">${N}</text>`;
  const shadow = `<ellipse cx="100" cy="77" rx="82" ry="4" fill="rgba(0,0,0,0.35)"/>`;
  const glass = (pts, hi) => `<polygon points="${pts}" fill="#16324a"/><polygon points="${hi}" fill="#9fd4ff" opacity="0.75"/>`;
  const door = (x) => `<line x1="${x}" y1="38" x2="${x}" y2="60" stroke="#0b0f12" stroke-width="1" opacity="0.3"/>`;
  let inner = "";
  if (b === "f1") {
    inner = shadow
      + sw(46, 62, 13) + sw(162, 62, 13)
      + `<rect x="20" y="24" width="24" height="5" rx="2" fill="${P}" stroke="#0b0f12" stroke-width="1"/>`
      + `<rect x="30" y="26" width="4" height="22" fill="#20262a"/>`
      + `<rect x="72" y="46" width="64" height="14" rx="6" fill="${P}" stroke="#0b0f12" stroke-width="1.5"/>`
      + `<polygon points="136,50 180,55 180,59 136,58" fill="${P}" stroke="#0b0f12" stroke-width="1"/>`
      + `<rect x="176" y="52" width="16" height="4" rx="2" fill="#20262a"/>`
      + `<rect x="188" y="46" width="3" height="12" fill="${P}"/>`
      + `<circle cx="104" cy="42" r="6" fill="#16324a"/><rect x="100" y="40" width="8" height="3" fill="#9fd4ff"/>`
      + `<polygon points="88,46 96,34 100,46" fill="${T}"/>`
      + num(104, 52, 10, 12);
  } else if (b === "nascar") {
    inner = shadow
      + sw(58, 64, 11) + sw(148, 64, 11)
      + `<rect x="12" y="20" width="22" height="4" rx="2" fill="${P}"/>`
      + `<rect x="20" y="22" width="4" height="16" fill="#20262a"/>`
      + `<rect x="26" y="36" width="150" height="24" rx="6" fill="${P}" stroke="#0b0f12" stroke-width="1.5"/>`
      + glass("72,36 82,24 118,24 130,36", "86,27 112,27 120,34 80,34")
      + `<rect x="170" y="42" width="6" height="5" fill="#fff3cf"/>`
      + `<rect x="28" y="42" width="4" height="6" fill="#e8362c"/>`
      + `<rect x="30" y="50" width="140" height="4" fill="${T}" opacity="0.6"/>`
      + door(84) + door(120)
      + num(100, 48, 12, 14);
  } else if (b === "tourer") {
    inner = shadow
      + sw(58, 64, 11) + sw(148, 64, 11)
      + `<rect x="24" y="34" width="10" height="4" rx="2" fill="${T}"/>`
      + `<rect x="28" y="36" width="148" height="22" rx="8" fill="${P}" stroke="#0b0f12" stroke-width="1.5"/>`
      + glass("74,36 86,25 116,25 128,36", "88,28 112,28 120,34 82,34")
      + `<rect x="170" y="42" width="6" height="5" fill="#fff3cf"/>`
      + `<rect x="30" y="42" width="4" height="6" fill="#e8362c"/>`
      + `<rect x="32" y="50" width="140" height="4" fill="${T}" opacity="0.6"/>`
      + door(86) + door(122)
      + num(102, 47, 12, 13);
  } else if (b === "drift") {
    inner = shadow
      + sw(56, 64, 12) + sw(148, 64, 11)
      + `<rect x="6" y="14" width="26" height="5" rx="2" fill="${P}"/>`
      + `<rect x="6" y="14" width="26" height="2" fill="${T}"/>`
      + `<rect x="14" y="16" width="5" height="26" fill="#20262a"/>`
      + `<rect x="22" y="38" width="158" height="22" rx="10" fill="${P}" stroke="#0b0f12" stroke-width="1.5"/>`
      + glass("76,38 88,27 116,27 128,38", "90,30 112,30 120,36 84,36")
      + `<rect x="172" y="44" width="6" height="5" fill="#fff3cf"/>`
      + `<rect x="24" y="44" width="4" height="6" fill="#e8362c"/>`
      + `<rect x="26" y="52" width="148" height="4" fill="${T}" opacity="0.6"/>`
      + door(88) + door(124)
      + num(100, 49, 12, 13);
  } else if (b === "proto") {
    inner = shadow
      + sw(58, 64, 10) + sw(148, 64, 10)
      + `<path d="M 20 60 L 26 48 Q 60 44 88 42 L 108 30 Q 112 26 120 26 L 130 26 Q 136 26 140 30 L 148 42 L 170 44 Q 178 45 179 51 L 179 57 Q 179 60 173 60 L 26 60 Q 20 60 20 60 Z" fill="${P}" stroke="#0b0f12" stroke-width="1.5"/>`
      + `<polygon points="64,42 70,26 76,42" fill="${T}"/>`
      + glass("104,30 124,30 136,42 100,42", "110,32 122,32 130,40 106,40")
      + `<rect x="172" y="54" width="14" height="3" rx="1" fill="#20262a"/>`
      + `<rect x="172" y="48" width="5" height="4" fill="#fff3cf"/>`
      + `<rect x="22" y="48" width="4" height="5" fill="#e8362c"/>`
      + num(118, 50, 10, 12);
  } else {
    inner = shadow
      + sw(58, 64, 11) + sw(148, 64, 11)
      + `<path d="M 24 60 L 28 44 Q 30 40 38 39 L 70 36 L 86 24 Q 90 20 98 20 L 114 20 Q 120 20 124 24 L 132 36 L 162 38 Q 172 39 175 45 L 176 54 Q 176 60 170 60 L 30 60 Q 24 60 24 60 Z" fill="${P}" stroke="#0b0f12" stroke-width="1.5"/>`
      + glass("78,36 90,26 110,26 124,36", "92,28 106,28 116,34 84,34")
      + `<rect x="170" y="46" width="6" height="5" fill="#fff3cf"/>`
      + `<rect x="27" y="46" width="4" height="6" fill="#e8362c"/>`
      + `<rect x="30" y="50" width="140" height="4" fill="${T}" opacity="0.6"/>`
      + door(88) + door(124)
      + `<rect x="126" y="32" width="6" height="4" fill="#0b0f12"/>`
      + num(102, 50, 11, 13);
  }
  return `<svg class="tdl-sel-svg" viewBox="0 0 200 90" aria-hidden="true"><g transform="rotate(-3 100 45)">${inner}</g></svg>`;
}

export function makeCarSelect(doc, roster, opts) {
  const o = opts || {};
  if (!doc.getElementById("tdlSelectCss")) {
    const st = doc.createElement("style");
    st.id = "tdlSelectCss";
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const root = doc.createElement("div");
  root.className = "tdl-select";
  root.id = "tdlSelect";
  const labels = ["TOP SPEED", "ACCEL", "HANDLING", "BOOST"];
  const cards = roster.map((car, i) => {
    const bars = labels.map((lb, k) => {
      const v = barVal(k, car.spec);
      return `<div class="tdl-sel-bar"><span>${lb}</span><div class="tdl-sel-track"><div class="tdl-sel-fill" style="width:${v}%;background:${car.paint}"></div></div><div class="tdl-sel-val">${v}</div></div>`;
    }).join("");
    return `<div class="tdl-sel-car" data-id="${car.id}" data-i="${i}"><div class="tdl-sel-top"><div class="tdl-sel-num" style="background:${car.paint}">${car.number}</div><div class="tdl-sel-name">${car.name}</div><div class="tdl-sel-tag">${car.tag}</div></div><div class="tdl-sel-model">${car.model}</div>${carSvg(car)}${bars}<div class="tdl-sel-blurb">${car.blurb}</div></div>`;
  }).join("");
  root.innerHTML = `<div class="tdl-sel-card"><div class="tdl-sel-kicker">TIDELINE - RISING CIRCUIT</div><div class="tdl-sel-title">CHOOSE YOUR RIDE</div><div class="tdl-sel-sub">Six cars. Real tradeoffs. The spec bars are the physics: top speed, launch, grip and boost all change how the car drives.</div><div class="tdl-sel-grid">${cards}</div><div class="tdl-sel-foot"><span class="tdl-sel-hint"><span class="tdl-sel-key">ARROWS</span> pick &nbsp;<span class="tdl-sel-key">ENTER</span> start &nbsp;or click a card</span><button class="tdl-sel-btn" id="tdlSelStart" type="button">START RACE</button></div></div>`;
  const host = doc.getElementById("stage") || doc.body;
  host.appendChild(root);
  let sel = 0;
  let open = false;
  const els = Array.from(root.querySelectorAll(".tdl-sel-car"));
  function paint() { els.forEach((el, i) => el.classList.toggle("sel", i === sel)); }
  function choose(i) { sel = ((i % roster.length) + roster.length) % roster.length; paint(); }
  function confirm() { const id = roster[sel].id; if (o.onStart) o.onStart(id); }
  els.forEach((el, i) => el.addEventListener("click", () => { choose(i); }));
  root.querySelector("#tdlSelStart").addEventListener("click", () => confirm());
  doc.addEventListener("keydown", (e) => {
    if (!open) return;
    if (e.key === "ArrowLeft") { choose(sel - 1); e.preventDefault(); }
    else if (e.key === "ArrowRight") { choose(sel + 1); e.preventDefault(); }
    else if (e.key === "ArrowUp") { choose(sel - 3); e.preventDefault(); }
    else if (e.key === "ArrowDown") { choose(sel + 3); e.preventDefault(); }
    else if (e.key === "Enter") { e.preventDefault(); confirm(); }
  });
  paint();
  return {
    show() { open = true; root.classList.add("show"); return this; },
    hide() { open = false; root.classList.remove("show"); return this; },
    isOpen() { return open; },
    selected() { return roster[sel].id; },
    choose(id) { const i = roster.findIndex((r) => r.id === id); if (i >= 0) choose(i); return this; },
    confirm() { confirm(); return this; },
  };
}
