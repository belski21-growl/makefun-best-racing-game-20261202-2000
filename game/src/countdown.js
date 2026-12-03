// COUNTDOWN 3-2-1-GO — shown after START RACE, before the cars are released.
// Self-contained DOM overlay (no index.html or CSS changes needed).
// run(onGo): shows 3, 2, 1 (700ms each), then GO! (calls onGo at once, hides after 650ms).
// show(step): display one step statically (for headless capture).
// During the countdown the game stays frozen, so the race timer starts at GO.

const CSS = `
.tdl-count{position:absolute;inset:0;display:none;z-index:80;align-items:center;justify-content:center;pointer-events:none;font-family:"URW Gothic","DejaVu Sans",system-ui,sans-serif}
.tdl-count.show{display:flex}
.tdl-count-num{font-size:180px;line-height:1;font-weight:900;letter-spacing:.02em;color:#ffffff;text-shadow:0 6px 0 rgba(0,0,0,.35),0 0 60px rgba(255,255,255,.35);animation:tdlCountPop .68s cubic-bezier(.2,1.4,.4,1) both}
.tdl-count-num.go{font-size:150px;color:#ff3b30;text-shadow:0 6px 0 rgba(0,0,0,.35),0 0 80px rgba(255,59,48,.8)}
@keyframes tdlCountPop{0%{transform:scale(1.9);opacity:0}25%{transform:scale(1);opacity:1}80%{transform:scale(1);opacity:1}100%{transform:scale(.92);opacity:.9}}
.tdl-count-flash{position:absolute;inset:0;background:radial-gradient(circle at 50% 50%,rgba(255,59,48,.45),rgba(255,59,48,0) 70%);opacity:0;pointer-events:none}
.tdl-count-flash.on{animation:tdlFlash .6s ease-out both}
@keyframes tdlFlash{0%{opacity:0}20%{opacity:1}100%{opacity:0}}
`;

const STEPS = [
  { text: "3", color: "#ffffff" },
  { text: "2", color: "#ffd94d" },
  { text: "1", color: "#ff7a2e" },
  { text: "GO!", color: "#ff3b30", go: true },
];

export function makeCountdown(doc) {
  if (!doc.getElementById("tdlCountCss")) {
    const st = doc.createElement("style");
    st.id = "tdlCountCss";
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const root = doc.createElement("div");
  root.className = "tdl-count";
  root.id = "tdlCount";
  root.innerHTML = `<div class="tdl-count-flash" id="tdlCountFlash"></div><div class="tdl-count-num" id="tdlCountNum">3</div>`;
  const host = doc.getElementById("stage") || doc.body;
  host.appendChild(root);
  const elNum = root.querySelector("#tdlCountNum");
  const elFlash = root.querySelector("#tdlCountFlash");
  let timers = [];
  let active = false;

  function clearTimers() {
    for (const t of timers) clearTimeout(t);
    timers = [];
  }
  function pop(step) {
    elNum.textContent = step.text;
    elNum.style.color = step.color;
    elNum.classList.toggle("go", !!step.go);
    elNum.classList.remove("tdl-count-num");
    void elNum.offsetWidth;
    elNum.classList.add("tdl-count-num");
    if (step.go) {
      elFlash.classList.remove("on");
      void elFlash.offsetWidth;
      elFlash.classList.add("on");
    }
  }
  const api = {
    isActive() { return active; },
    show(stepText) {
      const step = STEPS.find((s) => s.text === stepText) || STEPS[0];
      clearTimers();
      active = true;
      root.classList.add("show");
      pop(step);
      return api;
    },
    hide() {
      clearTimers();
      active = false;
      root.classList.remove("show");
      return api;
    },
    run(onGo) {
      if (active) return api;
      active = true;
      root.classList.add("show");
      pop(STEPS[0]);
      timers.push(setTimeout(() => pop(STEPS[1]), 700));
      timers.push(setTimeout(() => pop(STEPS[2]), 1400));
      timers.push(setTimeout(() => {
        pop(STEPS[3]);
        if (onGo) onGo();
      }, 2100));
      timers.push(setTimeout(() => api.hide(), 2750));
      return api;
    },
  };
  return api;
}
