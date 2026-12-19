/* Quick style: layered on top of the active theme. Saved in config.style. */
(() => {
"use strict";
const { $, $$ } = C;

const DEFAULTS = {
  accent: "", nav: "top", covers: "portrait", radius: "soft", density: "cozy",
  font: "segoe", bg: "solid", sideCollapsed: false, glow: true, blur: true, motion: true, recent: true, labels: true,
  // Game cards
  libView: "",
  // Size of the whole app (%), and the moving background behind it
  scale: 100, fx: "off", fxStrength: 60,
  speedFmt: "MB",
  cardSub: "playtime", playFmt: "hours", dateFmt: "relative", achBadge: "lists", nameLines: "1", cleanNames: false,
};
const CARD_KEYS = ["cardSub", "playFmt", "dateFmt", "achBadge", "nameLines", "cleanNames"];
const ACCENTS = ["", "#5b8cff", "#3ea6ff", "#66c0f4", "#2dd4bf", "#3ddc97", "#a3e635",
  "#facc15", "#ff7a3d", "#ff5d6c", "#f472b6", "#a78bfa"];
const RADIUS = { sharp: [4, 3, 6], soft: [12, 10, 16], round: [18, 16, 24] };  // radius, card, panel
const DENSITY = { compact: [0.75, 16], cozy: [1, 28], roomy: [1.3, 40] };      // gap scale, page pad
const FONTS = {
  segoe: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
  bahnschrift: 'Bahnschrift, "Segoe UI", system-ui, sans-serif',
  cascadia: '"Cascadia Code", "Cascadia Mono", Consolas, monospace',
  system: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
};
// Theme variables a saved theme carries.
const THEME_VARS = ["--bg", "--bg-elev", "--surface", "--surface-hover", "--border", "--text",
  "--text-dim", "--accent", "--accent-text", "--danger", "--ok", "--shadow"];

let style = { ...DEFAULTS };
let saveTimer;

function contrastText(hex) {
  const m = hex.replace("#", "").match(/.{2}/g);
  if (!m) return "#fff";
  const [r, g, b] = m.map((x) => parseInt(x, 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? "#0b0d12" : "#ffffff";
}

function apply() {
  const s = style;
  const b = document.body;
  b.classList.toggle("nav-side", s.nav === "side");
  b.classList.toggle("side-collapsed", !!s.sideCollapsed);
  const tg = $("#side-toggle");
  if (tg) {
    tg.title = s.sideCollapsed ? "Expand sidebar (Ctrl+B)" : "Collapse sidebar (Ctrl+B)";
    tg.querySelector("span").textContent = s.sideCollapsed ? "Expand" : "Collapse";
  }
  b.classList.toggle("covers-wide", s.covers === "wide");
  b.classList.toggle("no-glow", !s.glow);
  b.classList.toggle("no-blur", !s.blur);
  b.classList.toggle("no-motion", !s.motion);
  b.classList.toggle("hide-recent", !s.recent);
  b.classList.toggle("hide-labels", !s.labels);
  b.classList.toggle("names-2", s.nameLines === "2");
  ["solid", "glow", "art"].forEach((k) => b.classList.toggle(`bg-${k}`, s.bg === k));
  const [r, cr, pr] = RADIUS[s.radius] || RADIUS.soft;
  const [gap, pad] = DENSITY[s.density] || DENSITY.cozy;
  // Only override what the user changed, so a theme's own corners and font still show by default.
  let css = `:root{--gap:${gap};--pad:${pad}px;`;
  if (s.radius !== DEFAULTS.radius) css += `--radius:${r}px;--card-radius:${cr}px;--panel-radius:${pr}px;`;
  if (s.font !== DEFAULTS.font) css += `--font:${FONTS[s.font] || FONTS.segoe};`;
  css += "}";
  if (s.accent) css += `:root{--accent:${s.accent};--accent-text:${contrastText(s.accent)};}`;
  $("#style-vars").textContent = css;
  applyScale();
  refreshArt();
  if (C.bgfx) C.bgfx.apply(s);
  syncControls();
}

// Size: WebView2's own zoom in the app (everything scales, like Ctrl+wheel in a browser);
// CSS zoom when Cinder runs in a normal browser.
let zoomNow = 1;
function applyScale() {
  const z = Math.max(0.8, Math.min(1.5, (+style.scale || 100) / 100));
  if (z === zoomNow) return;
  zoomNow = z;
  const api = window.pywebview && window.pywebview.api;
  const css = () => { document.documentElement.style.zoom = z === 1 ? "" : String(z); };
  if (api && typeof api.set_zoom === "function") api.set_zoom(z).then((ok) => { if (!ok) css(); else document.documentElement.style.zoom = ""; }).catch(css);
  else css();
}
// pywebview's bridge can show up after the first apply: zoom again once it's there.
window.addEventListener("pywebviewready", () => { const z = zoomNow; zoomNow = 0; style.scale = Math.round(z * 100); applyScale(); });

function nudgeScale(d) {
  const v = d === 0 ? 100 : Math.max(80, Math.min(150, (+style.scale || 100) + d));
  set("scale", v);
  C.toast(`Size ${v}%`);
}

function refreshArt() {
  const recent = C.S.games.filter((g) => g.lastplayed && g.installed).sort((a, b) => b.lastplayed - a.lastplayed)[0];
  document.documentElement.style.setProperty("--bg-art", recent ? `url("/art/${recent.appid}/hero")` : "none");
}

function syncControls() {
  $$("[data-style]").forEach((seg) => {
    $$("button", seg).forEach((btn) => btn.classList.toggle("on", btn.dataset.v === style[seg.dataset.style]));
  });
  $$("[data-style-bool]").forEach((cb) => (cb.checked = !!style[cb.dataset.styleBool]));
  $$("[data-style-select]").forEach((sel) => (sel.value = style[sel.dataset.styleSelect]));
  const ex = (id, txt) => { const e = $(id); if (e) e.textContent = txt; };
  ex("#fmt-play-ex", `Example: ${C.fmtPlay(44000)}`);
  ex("#fmt-speed-ex", `Example: ${C.fmtSpeed(12.5 * 1048576)}`);
  ex("#fmt-date-ex", `Example: ${C.fmtAgo(Date.now() / 1000 - 2 * 86400)}`);
  $$("#st-accent [data-accent]").forEach((btn) => btn.classList.toggle("on", btn.dataset.accent === (style.accent || "")));
  const sc = $("#set-scale");
  if (sc) { sc.value = style.scale || 100; $("#set-scale-v").textContent = `${style.scale || 100}%`; }
  const fs = $("#set-fx-strength");
  if (fs) { fs.value = style.fxStrength; $("#row-fx-strength").classList.toggle("disabled", style.fx === "off"); }
  $$("#fx-picks [data-fx]").forEach((b) => b.classList.toggle("on", b.dataset.fx === style.fx));
  const custom = $("#st-accent-custom");
  if (custom && style.accent && !ACCENTS.includes(style.accent)) custom.value = style.accent;
}

function set(key, value) {
  style[key] = value;
  // "Tall/Wide covers" and the Covers/Banners views are the same choice.
  if (key === "covers" && (!style.libView || style.libView === "grid" || style.libView === "wide")) style.libView = value === "wide" ? "wide" : "grid";
  if (key === "libView" && (value === "grid" || value === "wide")) style.covers = value === "wide" ? "wide" : "portrait";
  apply();
  if (key === "covers" || key === "libView" || CARD_KEYS.includes(key)) {
    C.library.render();
    if (CARD_KEYS.includes(key) || key === "libView") C.library.ensureAch && C.library.ensureAch();
  }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => C.saveConfig({ style }), 400);
}

function toggleSidebar() {
  if (style.nav !== "side") return;
  set("sideCollapsed", !style.sideCollapsed);
}

function bind() {
  $("#side-toggle").addEventListener("click", toggleSidebar);
  $("#st-accent").innerHTML = ACCENTS.map((c) =>
    `<button data-accent="${c}" title="${c || "Theme default"}" style="${c ? `background:${c}` : ""}" class="${c ? "" : "auto"}"></button>`).join("")
    + '<label class="custom" title="Custom color"><input type="color" id="st-accent-custom" value="#5b8cff"></label>';
  $("#st-accent").addEventListener("click", (e) => {
    const b = e.target.closest("[data-accent]");
    if (b) set("accent", b.dataset.accent);
  });
  $("#st-accent-custom").addEventListener("input", (e) => set("accent", e.target.value));
  $$("[data-style]").forEach((seg) => seg.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-v]");
    if (b) set(seg.dataset.style, b.dataset.v);
  }));
  $$("[data-style-bool]").forEach((cb) => cb.addEventListener("change", () => set(cb.dataset.styleBool, cb.checked)));
  $$("[data-style-select]").forEach((sel) => sel.addEventListener("change", () => set(sel.dataset.styleSelect, sel.value)));
  const sc = $("#set-scale");
  sc.addEventListener("input", () => { $("#set-scale-v").textContent = `${sc.value}%`; });
  sc.addEventListener("change", () => set("scale", +sc.value));
  $("#set-scale-0").addEventListener("click", () => set("scale", 100));
  const fs = $("#set-fx-strength");
  fs.addEventListener("input", () => { style.fxStrength = +fs.value; C.bgfx && C.bgfx.apply(style); });
  fs.addEventListener("change", () => set("fxStrength", +fs.value));
  document.addEventListener("keydown", (e) => {
    if (!e.ctrlKey || e.altKey) return;
    if (e.key === "=" || e.key === "+") { e.preventDefault(); nudgeScale(10); }
    else if (e.key === "-" || e.key === "_") { e.preventDefault(); nudgeScale(-10); }
    else if (e.key === "0" && !e.target.matches?.("input, textarea")) { e.preventDefault(); nudgeScale(0); }
  });
}

/** Put a group of style keys back to their defaults (Settings → Reset this section). */
function reset(keys) {
  for (const k of keys) style[k] = DEFAULTS[k];
  apply();
  C.library.render();
  clearTimeout(saveTimer);
  C.saveConfig({ style });
}

C.style = {
  get: () => style, DEFAULTS, reset, FONTS, RADIUS, contrastText,
  load(saved) { style = { ...DEFAULTS, ...(saved || {}) }; apply(); },
  apply, refreshArt, toggleSidebar, set, init: bind,
};
})();
