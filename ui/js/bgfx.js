/* Moving backgrounds (Settings → Look → Moving background).

   Game art: the game you point at (or last played), blurred, drifting slowly.
   Aurora: soft bands of the theme's colors. Starfield and Embers: a few hundred
   points on a canvas. Film grain: moving noise.
   Everything stops while a game runs, while Cinder is hidden, and when Animations are off. */
(() => {
"use strict";
const { $, S } = C;
const MODES = [
  ["off", "Off"], ["art", "Game art"], ["aurora", "Aurora"], ["stars", "Starfield"], ["embers", "Embers"], ["grain", "Film grain"],
];
const F = { mode: "off", strength: 60, motion: true, raf: 0, cv: null, ctx: null, parts: [], last: 0, art: 0, hoverT: 0, artFor: 0 };
const root = () => $("#bgfx");

function paused() {
  return document.hidden || !F.motion || !!(S.steam && S.steam.playing);
}

function build(mode) {
  const el = root();
  stopLoop();
  el.innerHTML = "";
  el.className = `bgfx fx-${mode}`;
  F.cv = F.ctx = null;
  if (mode === "art") {
    el.innerHTML = '<i class="fx-a on"></i><i class="fx-a"></i>';
    showArt(lastPlayed(), true);
  } else if (mode === "aurora") {
    el.innerHTML = '<i class="au au1"></i><i class="au au2"></i><i class="au au3"></i><i class="au au4"></i>';
  } else if (mode === "grain") {
    el.innerHTML = '<i class="gr"></i><i class="vig"></i>';
  } else if (mode === "stars" || mode === "embers") {
    F.cv = document.createElement("canvas");
    el.appendChild(F.cv);
    F.ctx = F.cv.getContext("2d");
    size();
    seed(mode);
  }
}

// ---------- game art ----------
function lastPlayed() {
  const g = (S.games || []).filter((x) => x.lastplayed).sort((a, b) => b.lastplayed - a.lastplayed)[0];
  return g ? g.appid : 0;
}
function showArt(appid, instant) {
  if (!appid || appid === F.artFor) return;
  F.artFor = appid;
  const url = `/art/${appid}/hero`;
  const img = new Image();
  img.onload = () => {
    if (F.mode !== "art" || F.artFor !== appid) return;
    const ls = root().querySelectorAll(".fx-a");
    if (ls.length < 2) return;
    const [next, cur] = ls[0].classList.contains("on") ? [ls[1], ls[0]] : [ls[0], ls[1]];
    next.style.backgroundImage = `url("${url}")`;
    if (instant) next.style.transition = "none";
    next.classList.add("on");
    cur.classList.remove("on");
    if (instant) requestAnimationFrame(() => { next.style.transition = ""; });
  };
  img.src = url;
}
// Rest the pointer on a game for a moment and the background becomes it.
document.addEventListener("mouseover", (e) => {
  if (F.mode !== "art") return;
  const card = e.target.closest && e.target.closest("[data-appid], [data-app]");
  if (!card) return;
  const id = +(card.dataset.appid || card.dataset.app);
  if (!id) return;
  clearTimeout(F.hoverT);
  F.hoverT = setTimeout(() => showArt(id), 450);
}, { passive: true });

// ---------- particles ----------
function size() {
  if (!F.cv) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  F.cv.width = Math.round(innerWidth * dpr / 2);   // half resolution: it's a soft background
  F.cv.height = Math.round(innerHeight * dpr / 2);
}
function seed(mode) {
  const w = F.cv.width, h = F.cv.height, n = mode === "stars" ? Math.round((w * h) / 2600) : Math.round((w * h) / 4200);
  F.parts = Array.from({ length: Math.min(700, n) }, () => newPart(mode, w, h, true));
}
function newPart(mode, w, h, anywhere) {
  if (mode === "stars") return { x: Math.random() * w, y: Math.random() * h, z: Math.random(), tw: Math.random() * 6.28 };
  return { x: Math.random() * w, y: anywhere ? Math.random() * h : h + 10, r: 0.7 + Math.random() * 2.1,
    vy: 10 + Math.random() * 26, sway: Math.random() * 6.28, life: Math.random(), hue: EMBER[Math.floor(Math.random() * EMBER.length)] };
}
const EMBER = ["#ff8a3d", "#ffb35c", "#ff5a2a", "#ffd08a"];
function draw(now) {
  F.raf = 0;
  if (paused() || !F.ctx) return;
  F.raf = requestAnimationFrame(draw);
  if (now - F.last < 32) return;   // ~30 fps is plenty for a background
  const dt = Math.min(0.1, (now - (F.last || now)) / 1000);
  F.last = now;
  const c = F.ctx, w = F.cv.width, h = F.cv.height;
  c.clearRect(0, 0, w, h);
  if (F.mode === "stars") {
    c.fillStyle = "#fff";
    for (const p of F.parts) {
      p.x -= (4 + p.z * 18) * dt;
      if (p.x < -2) { p.x = w + 2; p.y = Math.random() * h; }
      p.tw += dt * (1 + p.z * 2);
      c.globalAlpha = (0.25 + p.z * 0.75) * (0.7 + 0.3 * Math.sin(p.tw));
      const r = 0.4 + p.z * 1.3;
      c.fillRect(p.x, p.y, r, r);
    }
  } else {
    c.shadowBlur = 8;
    for (const p of F.parts) {
      c.fillStyle = c.shadowColor = p.hue;
      p.y -= p.vy * dt;
      p.sway += dt * 1.3;
      p.x += Math.sin(p.sway) * 6 * dt;
      p.life += dt * 0.08;
      if (p.y < -10) Object.assign(p, newPart("embers", w, h, false));
      c.globalAlpha = Math.max(0, Math.min(1, p.y / h)) * (0.5 + 0.5 * Math.sin(p.life * 6.28));
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, 6.283);
      c.fill();
    }
    c.shadowBlur = 0;
  }
  c.globalAlpha = 1;
}
function stopLoop() { if (F.raf) cancelAnimationFrame(F.raf); F.raf = 0; }
function tick() {
  const el = root();
  if (!el) return;
  const p = paused();
  el.classList.toggle("paused", p);
  if (!p && F.ctx && !F.raf) { F.last = 0; F.raf = requestAnimationFrame(draw); }
  if (p) stopLoop();
  if (F.mode === "art" && !F.artFor) showArt(lastPlayed(), true);
}

/** Called by the style module whenever settings change. */
function apply(style) {
  const mode = MODES.some(([k]) => k === style.fx) ? style.fx : "off";
  F.strength = Math.max(10, Math.min(100, +style.fxStrength || 60));
  F.motion = style.motion !== false;
  const el = root();
  if (!el) return;
  if (mode !== F.mode || !el.firstChild && mode !== "off") { F.mode = mode; F.artFor = 0; build(mode); }
  el.hidden = mode === "off";
  el.style.setProperty("--fx", (F.strength / 100).toFixed(2));
  tick();
}

function pickers() {
  const box = $("#fx-picks");
  if (!box) return;
  box.innerHTML = MODES.map(([k, l]) => `<button class="fx-pick" data-fx="${k}"><span class="fx-sw fx-sw-${k}"></span>${l}</button>`).join("");
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-fx]");
    if (b) C.style.set("fx", b.dataset.fx);
  });
}

function init() {
  pickers();
  addEventListener("resize", () => { if (F.cv) { size(); seed(F.mode); } });
  document.addEventListener("visibilitychange", tick);
  setInterval(tick, 3000);   // a game starting or stopping
}

C.bgfx = { apply, init, showArt, MODES };
})();
