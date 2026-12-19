/* Boot: load state, wire global events, start the router. */
(() => {
"use strict";
const { $, $$, S } = C;

C.closeOverlays = () => $$(".overlay").forEach((o) => (o.hidden = true));

function bindGlobal() {
  const search = $("#search");
  search.addEventListener("input", () => C.views[C.route.tab].search?.(search.value, false));
  search.addEventListener("keydown", (e) => {
    if (e.key === "Enter") C.views[C.route.tab].search?.(search.value, true);
    if (e.key === "Escape") { search.value = ""; C.views[C.route.tab].search?.("", false); search.blur(); }
  });

  $("#nav-back").addEventListener("click", () => history.back());
  $("#btn-refresh").addEventListener("click", () => C.views[C.route.tab].refresh?.());
  $("#btn-settings").addEventListener("click", () => C.openSettings());
  $("#btn-user").addEventListener("click", () => C.toggleStatusMenu());

  $$(".overlay").forEach((o) => o.addEventListener("click", (e) => {
    if (e.target === o || e.target.closest("[data-close]")) C.closeOverlays();
  }));

  document.addEventListener("keydown", (e) => {
    const typing = e.target.matches("input, select, textarea");
    if (e.key === "Escape") { C.closeOverlays(); C.toggleStatusMenu(false); $("#card-menu").hidden = true; $("#list-picker").hidden = true; $("#lists-menu").hidden = true; }
    else if (e.key === "F5") { e.preventDefault(); C.views[C.route.tab].refresh?.(); }
    else if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "f" && e.ctrlKey)) {
      e.preventDefault(); search.focus(); search.select();
    } else if (e.key === "," && e.ctrlKey) { e.preventDefault(); C.openSettings(); }
    else if (e.ctrlKey && e.key.toLowerCase() === "b") { e.preventDefault(); C.style.toggleSidebar(); }
    else if (e.ctrlKey && /^[1-9]$/.test(e.key)) { e.preventDefault(); C.go(C.TABS[+e.key - 1].id); }
    else if (e.altKey && e.key === "ArrowLeft") { e.preventDefault(); history.back(); }
    else if (e.altKey && e.key === "ArrowRight") { e.preventDefault(); history.forward(); }
  });
  // Mouse back/forward buttons.
  window.addEventListener("mouseup", (e) => {
    if (e.button === 3) history.back();
    if (e.button === 4) history.forward();
  });

  window.addEventListener("hashchange", C.onRoute);
  window.addEventListener("hashchange", () => { try { localStorage.setItem("cinder.lastRoute", location.hash); } catch { /* private */ } });
  couchOnPad();
  // Nothing polls while Cinder is hidden or minimized; it catches up when you come back.
  let lastWake = Date.now();
  const wake = () => {
    if (document.hidden || Date.now() - lastWake < 20000) return;
    lastWake = Date.now();
    C.library.load(true, true);
    C.refreshStatus();
    C.lists.loadSteam().then(() => C.lists.renderChip());
  };
  window.addEventListener("focus", wake);
  document.addEventListener("visibilitychange", wake);
  setInterval(() => { if (!document.hidden) C.refreshStatus(); }, 15000);
}

// Settings → Startup → Open Cinder to: a tab, one of your lists, or wherever you left off.
function startPlace() {
  // 0.24 added Home: open to it once, unless you'd picked something other than the Library.
  try {
    if (!localStorage.getItem("cinder.homeIntro")) {
      localStorage.setItem("cinder.homeIntro", "1");
      if ((S.config.start_tab || "library") === "library") C.saveConfig({ start_tab: "home" });
    }
  } catch { /* private */ }
  if (location.hash && location.hash !== "#" && location.hash !== "#/") return;
  const st = S.config.start_tab || "library";
  if (st === "last") {
    let h = "";
    try { h = localStorage.getItem("cinder.lastRoute") || ""; } catch { /* private */ }
    if (/^#\/[a-z]+/.test(h)) history.replaceState(null, "", h);
  } else if (st.startsWith("list:")) {
    history.replaceState(null, "", "#/library");
    C.lists.select(st.slice(5));
  }
}

// Settings → Couch & controller: the first press on a controller opens couch mode.
function couchOnPad() {
  window.addEventListener("gamepadconnected", async () => {
    if (!S.config.couch_on_controller || (C.couch && C.couch.isOpen()) || document.hidden || (S.steam && S.steam.playing)) return;
    const api = window.pywebview && window.pywebview.api;
    const front = api && api.foreground ? await api.foreground().catch(() => true) : document.hasFocus();
    if (front) C.couch.open();
  });
}

async function init() {
  C.renderNav();
  bindGlobal();
  Object.values(C.views).forEach((v) => v.init && v.init());
  C.settings.init();
  C.style.init();
  C.activity.init();
  C.gamepage.init();
  C.lists.init();
  C.mine.init();
  C.extras.init();
  C.review.init();
  C.remoteCfg.init();
  C.padnav.init();
  C.showcase.init();
  C.bgfx.init();
  C.themeMaker.init();
  C.palette.init();
  const libraryLoad = C.library.load(true);  // start reading the library right away
  C.library.paintCached();  // and show last session's library while it loads
  try {
    const st = await C.api("/api/state");
    Object.assign(S, { config: st.config, defaults: st.defaults || {}, themes: st.themes, user: st.user, steam: st.steam, platform: st.platform, install: st.install });
    $("#version").textContent = `v${st.version}`;
    C.settings.fill();
    C.style.load(st.config.style);
  } catch (e) { C.toast(e.message, true); }

  // Bind the window controls once pywebview's bridge has its methods (it can be ready
  // before or after this point, so check both ways).
  const ready = () => window.pywebview && window.pywebview.api && typeof window.pywebview.api.drag === "function";
  const tryBind = () => { if (ready()) { C.bindWindow(); return true; } return false; };
  if (!tryBind()) {
    window.addEventListener("pywebviewready", tryBind);
    let tries = 0;
    const t = setInterval(() => {
      if (tryBind()) clearInterval(t);
      else if (++tries > 100) { clearInterval(t); C.log("pywebview bridge never became ready: " + JSON.stringify(Object.keys((window.pywebview || {}).api || {}))); }
    }, 100);
  }

  C.lists.loadSteam().then(() => { C.lists.renderChip(); });
  startPlace();
  C.onRoute();
  await libraryLoad;
  C.mine.load();
  C.library.ensureAch();
  C.updates.poll();
  setTimeout(C.updates.poll, 5000);  // startup update checks finish in the background
}

init();
})();
