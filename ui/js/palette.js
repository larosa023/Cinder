/* Quick search (Ctrl+K): type to jump to a game, a tab, a list, a setting, or run an action.
   Enter opens the top result; Ctrl+Enter plays a game; arrow keys move. */
(() => {
"use strict";
const { $, $$, esc, S, ICON } = C;
const Q = { open: false, items: [], shown: [], sel: 0, recentActs: [] };

const I = {
  game: ICON.play,
  go: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  set: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></svg>',
  act: '<svg viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  theme: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" class="fill"/></svg>',
};

// ---------- what can be found ----------
function build() {
  const out = [];
  const hidden = new Set(S.config.hidden || []);
  for (const g of S.games) {
    if (hidden.has(g.appid)) continue;
    out.push({ kind: "game", label: C.gname(g.name), sub: [g.installed ? (g.update_pending ? "Update ready" : "Installed") : "Not installed", g.playtime ? C.fmtPlay(g.playtime) : ""].filter(Boolean).join(" · "),
      appid: g.appid, installed: !!g.installed, rank: g.lastplayed || 0, run: () => C.library.openDetail(g.appid), play: () => C.launch(g.appid) });
  }
  for (const t of C.TABS) out.push({ kind: "go", label: t.label, sub: "Go to", run: () => C.go(t.id) });
  for (const l of S.config.lists || []) {
    out.push({ kind: "list", label: l.name, sub: `Your list · ${l.appids.length} games`, run: () => { C.go("library"); setTimeout(() => C.lists.select(l.id), 30); } });
  }
  // Settings: each section, then each setting by its name (opens Settings filtered to it).
  for (const b of $$("#set-nav [data-pane]")) {
    out.push({ kind: "set", label: `Settings: ${b.textContent.trim()}`, sub: "Settings", run: () => C.openSettings(b.dataset.pane) });
  }
  for (const row of $$("#set-body .row")) {
    const name = (row.querySelector("strong") || {}).textContent;
    if (!name) continue;
    const pane = row.closest(".pane").dataset.pane;
    const label = name.replace(/\s+(Connected|Not set)$/, "").trim();
    out.push({ kind: "set", label, sub: `Setting · ${($(`#set-nav [data-pane="${pane}"]`) || {}).textContent || ""}`.trim(), keys: row.dataset.k || "",
      run: () => C.openSettings(pane, label) });
  }
  for (const t of S.themes || []) {
    out.push({ kind: "theme", label: `Theme: ${t.name}`, sub: t.id === S.config.theme ? "Current theme" : "Switch theme", run: () => { C.settings.setTheme(t.id); C.toast(`Theme: ${t.name}`); } });
  }
  for (const [k, l] of C.bgfx.MODES) {
    out.push({ kind: "act", label: `Moving background: ${l}`, sub: "Look", run: () => C.style.set("fx", k) });
  }
  const A = (label, sub, run, keys = "") => out.push({ kind: "act", label, sub, run, keys });
  A("Couch mode", "Controller-friendly full screen · F11", () => C.couch.open(), "big picture tv");
  A("Pick a random game", "From your installed games", () => { C.go("library"); setTimeout(() => $("#btn-random") && $("#btn-random").click(), 60); }, "random shuffle");
  A("Refresh", "Reload the library and Steam status · F5", () => { C.library.load(); C.refreshStatus(); }, "reload");
  A("Year in review", "Your year in games", () => C.review.open(), "recap wrapped stats");
  A("Make a theme", "Theme maker", () => C.themeMaker.open(), "create custom colors");
  A("Import a theme", "Add a theme file someone shared", () => C.themeMaker.importTheme());
  A("Check for Cinder updates", "Updates", () => { C.openSettings("updates"); $("#u-check").click(); }, "version");
  A("What's new in Cinder", "Changelog", () => $("#btn-news").click(), "changelog release notes");
  A("Bigger", "Size · Ctrl +", () => C.style.set("scale", Math.min(150, (C.style.get().scale || 100) + 10)), "zoom in larger");
  A("Smaller", "Size · Ctrl -", () => C.style.set("scale", Math.max(80, (C.style.get().scale || 100) - 10)), "zoom out");
  A("Normal size", "Size · Ctrl 0", () => C.style.set("scale", 100), "zoom reset");
  A("Open Steam", "Steam", () => C.act("steam_open"));
  A("Exit Steam", "Steam", () => C.act("steam_exit"), "close quit");
  A("Show all games", "Library", () => { C.go("library"); C.lists.select(null); }, "clear list");
  return out;
}

// ---------- matching ----------
function score(item, q) {
  const label = item.label.toLowerCase();
  const hay = `${label} ${(item.keys || "").toLowerCase()} ${(item.sub || "").toLowerCase()}`;
  const words = q.split(/\s+/).filter(Boolean);
  let s = 0;
  for (const w of words) {
    const i = label.indexOf(w);
    if (i === 0) s += 100;
    else if (i > 0 && /[\s:'(-]/.test(label[i - 1])) s += 70;
    else if (i > 0) s += 40;
    else if (hay.includes(w)) s += 20;
    else {
      // Letters in order (initials and the like): "bg3" finds "Baldur's Gate 3".
      let j = 0;
      for (const ch of label) if (ch === w[j]) j++;
      if (j < w.length) return -1;
      s += 8;
    }
  }
  if (label === q) s += 200;
  if (item.kind === "game") s += 6 + Math.min(4, (item.rank || 0) / 4e8);
  if (item.kind === "go") s += 5;
  return s;
}

function filter(q) {
  q = q.trim().toLowerCase();
  if (!q) {
    const games = Q.items.filter((i) => i.kind === "game" && i.rank).sort((a, b) => b.rank - a.rank).slice(0, 6);
    const tabs = Q.items.filter((i) => i.kind === "go").slice(0, 5);
    const acts = Q.items.filter((i) => ["Couch mode", "Pick a random game", "Make a theme"].includes(i.label));
    return [...games.map((g) => ({ ...g, group: "Recently played" })), ...tabs.map((t) => ({ ...t, group: "Go to" })), ...acts.map((a) => ({ ...a, group: "Actions" }))];
  }
  return Q.items.map((i) => [i, score(i, q)]).filter(([, s]) => s >= 0).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([i]) => i);
}

// ---------- the box ----------
const KIND = { game: "Game", go: "Tab", list: "List", set: "Setting", theme: "Theme", act: "Action" };
function paint() {
  const list = $("#qk-list");
  if (!Q.shown.length) { list.innerHTML = '<div class="qk-none">Nothing found</div>'; return; }
  let last = "";
  list.innerHTML = Q.shown.map((it, i) => {
    const head = it.group && it.group !== last ? `<div class="qk-group">${esc(it.group)}</div>` : "";
    last = it.group || last;
    const art = it.kind === "game" ? `<img alt="" loading="lazy" src="/art/${it.appid}/header" data-fail="hide">` : `<span class="qk-ico">${I[it.kind] || I.act}</span>`;
    return `${head}<button class="qk-item${i === Q.sel ? " on" : ""}" data-i="${i}" role="option">
      ${art}<span class="qk-t"><b>${esc(it.label)}</b><small>${esc(it.sub || "")}</small></span>
      <span class="qk-kind">${it.kind === "game" && i === Q.sel ? `Enter opens · Ctrl+Enter ${it.installed ? "plays" : "installs"}` : KIND[it.kind]}</span></button>`;
  }).join("");
  C.markLoaded && C.markLoaded(list);
  const on = list.querySelector(".qk-item.on");
  if (on) on.scrollIntoView({ block: "nearest" });
}

function open() {
  if (C.couch && C.couch.isOpen()) return;
  Q.open = true;
  Q.items = build();
  $("#qk").hidden = false;
  const inp = $("#qk-input");
  inp.value = "";
  Q.shown = filter("");
  Q.sel = 0;
  paint();
  setTimeout(() => inp.focus(), 0);
}
function close() { Q.open = false; $("#qk").hidden = true; }

function run(i, play) {
  const it = Q.shown[i];
  if (!it) return;
  close();
  if (play && it.play) it.play(); else it.run();
}

function bind() {
  const inp = $("#qk-input");
  inp.addEventListener("input", () => { Q.shown = filter(inp.value); Q.sel = 0; paint(); });
  inp.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); Q.sel = Math.min(Q.shown.length - 1, Q.sel + 1); paint(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); Q.sel = Math.max(0, Q.sel - 1); paint(); }
    else if (e.key === "PageDown") { e.preventDefault(); Q.sel = Math.min(Q.shown.length - 1, Q.sel + 8); paint(); }
    else if (e.key === "PageUp") { e.preventDefault(); Q.sel = Math.max(0, Q.sel - 8); paint(); }
    else if (e.key === "Enter") { e.preventDefault(); run(Q.sel, e.ctrlKey); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
  });
  $("#qk-list").addEventListener("mousemove", (e) => {
    const b = e.target.closest("[data-i]");
    if (b && +b.dataset.i !== Q.sel) { Q.sel = +b.dataset.i; $$(".qk-item", $("#qk-list")).forEach((x) => x.classList.toggle("on", x === b)); }
  });
  $("#qk-list").addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) run(+b.dataset.i, e.ctrlKey); });
  $("#btn-qk").addEventListener("click", () => (Q.open ? close() : open()));
  $("#qk").addEventListener("mousedown", (e) => { if (e.target.id === "qk") close(); });
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      e.stopPropagation();
      if (Q.open) close(); else open();
    }
  }, true);
}

C.palette = { init: bind, open, close, isOpen: () => Q.open };
})();
