/* Home tab: one page with what you'd want when you open Cinder.

   Continue playing, updates that are ready, friends in a game right now, wishlist sales,
   achievements you're close to finishing, and a random pick. Everything comes from data
   Cinder already has; the parts that need the internet (friends, wishlist) fill in when
   they arrive and simply stay hidden when they can't. */
(() => {
"use strict";
const { $, esc, S, ICON } = C;
const el = () => $("#view-home");
const H = { stats: null, friends: null, wish: null, ach: null, pick: 0, loading: 0 };

const hm = (m) => { m = Math.round(m || 0); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`; };

function greeting() {
  const h = new Date().getHours();
  const part = h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  const name = S.user && S.user.name ? `, ${S.user.name}` : "";
  return `${part}${name}`;
}

function recent() {
  return S.games.filter((g) => g.lastplayed && !(S.config.hidden || []).includes(g.appid))
    .sort((a, b) => b.lastplayed - a.lastplayed);
}

function pickRandom() {
  const meta = S.meta || {};
  const pool = S.games.filter((g) => g.installed && !g.shortcut && !(S.config.hidden || []).includes(g.appid)
    && ((meta[g.appid] || {}).status === "backlog" || !g.playtime || g.playtime < 120));
  const from = pool.length ? pool : S.games.filter((g) => g.installed);
  if (!from.length) return 0;
  let g = from[Math.floor(Math.random() * from.length)];
  if (from.length > 1 && g.appid === H.pick) g = from[(from.indexOf(g) + 1) % from.length];
  return g.appid;
}

async function load() {
  const n = ++H.loading;
  const paint = () => { if (n === H.loading && C.route.tab === "home") render(); };
  C.api("/api/stats").then((r) => { H.stats = r; paint(); }).catch(() => {});
  C.api("/api/achievements/summary").then((r) => { H.ach = r.games || {}; paint(); }).catch(() => {});
  C.api("/api/friends").then((r) => { H.friends = (r.friends || []).filter((f) => f.state === "ingame" && f.game); paint(); }).catch(() => { H.friends = []; });
  C.api("/api/wishlist").then((r) => {
    H.wish = (r.items || []).filter((i) => i.price && i.price.discount > 0).sort((a, b) => b.price.discount - a.price.discount);
    paint();
  }).catch(() => { H.wish = []; });
}

function heroHTML(g, more) {
  if (!g) {
    return `<section class="hm-hero empty"><div class="hm-hero-body"><h2>Nothing played yet</h2>
      <p>Start something from your library and it shows up here.</p>
      <button class="btn primary" data-go="library">Open your library</button></div></section>`;
  }
  const m = (S.meta || {})[g.appid] || {};
  const bits = [`Last played ${C.fmtAgo(g.lastplayed).toLowerCase()}`, g.playtime ? C.fmtPlay(g.playtime) : "", m.status ? C.statusLabel(m.status) : ""].filter(Boolean);
  return `<section class="hm-hero" data-app="${g.appid}">
    <img class="hm-hero-art" alt="" src="/art/${g.appid}/hero" data-fail="hide">
    <div class="hm-hero-body">
      <small class="hm-kicker">Continue playing</small>
      <img class="hm-logo" alt="${esc(g.name)}" src="/art/${g.appid}/logo" data-fail="hide" onerror="this.nextElementSibling.hidden=false">
      <h2 hidden>${esc(C.gname(g.name))}</h2>
      <p>${bits.map(esc).join(" · ")}</p>
      <div class="hm-acts">
        <button class="btn primary lg" data-play="${g.appid}">${g.installed ? ICON.play : ICON.down}${g.installed ? (g.update_pending ? "Update and play" : "Play") : "Install"}</button>
        <button class="btn lg" data-open="${g.appid}">Game page</button>
      </div>
    </div>
    <div class="hm-more">${more.map((x) => `
      <button class="hm-mini" data-open="${x.appid}" title="${esc(x.name)}">
        <img alt="" loading="lazy" src="/art/${x.appid}/header" data-fail="hide">
        <span><b>${esc(C.gname(x.name))}</b><small>${esc(C.fmtAgo(x.lastplayed))}</small></span>
        <i class="hm-mini-play" data-play="${x.appid}" title="${x.installed ? "Play" : "Install"}">${x.installed ? ICON.play : ICON.down}</i>
      </button>`).join("")}</div>
  </section>`;
}

function row(title, sub, items, extra = "") {
  if (!items) return "";
  return `<section class="hm-row"><div class="hm-row-head"><h2>${title}</h2>${sub ? `<small>${sub}</small>` : ""}<div class="spacer"></div>${extra}</div>
    <div class="hm-cards srow-items">${items}</div></section>`;
}

function render() {
  if (!el()) return;
  const rec = recent();
  const top = rec.find((g) => g.installed) || rec[0];
  const more = rec.filter((g) => g !== top).slice(0, 4);
  const st = H.stats;
  const pills = st ? `
    <span class="hm-pill"><b>${hm(st.week)}</b> this week</span>
    ${st.streak ? `<span class="hm-pill"><b>${st.streak}</b> day streak</span>` : ""}
    <span class="hm-pill"><b>${S.games.filter((g) => g.installed).length}</b> installed</span>` : "";

  const updates = S.games.filter((g) => g.installed && g.update_pending);
  const updHTML = updates.length ? row("Updates ready", `${updates.length} game${updates.length === 1 ? "" : "s"}`, updates.slice(0, 12).map((g) => `
    <div class="hm-card wide" data-open="${g.appid}" role="button" tabindex="0">
      <img alt="" loading="lazy" src="/art/${g.appid}/header" data-fail="hide">
      <div class="hm-card-b"><b>${esc(C.gname(g.name))}</b>${g.download ? `<small>${g.download.state === "paused" ? "Paused" : "Downloading"}</small>` : "<small>Update ready</small>"}</div>
      ${g.download ? "" : `<button class="btn sm" data-update="${g.appid}">${ICON.down}Update</button>`}
    </div>`).join(""), updates.length > 1 ? `<button class="btn sm" data-update-all>${ICON.down}Update all</button>` : "") : "";

  const fr = H.friends || [];
  const frHTML = fr.length ? row("Friends playing now", "", fr.slice(0, 16).map((f) => `
    <div class="hm-friend" data-sid="${esc(f.steamid)}" role="button" tabindex="0" title="View ${esc(f.name)}'s profile">
      <span class="f-av"><b>${esc((f.name || "?")[0].toUpperCase())}</b><img loading="lazy" alt="" src="${esc(f.avatar)}" data-fail="hide"></span>
      <span><b>${esc(f.name)}</b><small>${esc(f.game)}</small></span></div>`).join("")) : "";

  const wish = H.wish || [];
  const wishHTML = wish.length ? row("On sale from your wishlist", "", wish.slice(0, 12).map((i) => `
    <div class="hm-card wide" data-store="${i.appid}" role="button" tabindex="0">
      <img alt="" loading="lazy" src="${esc(i.image)}" data-fallback="/art/${i.appid}/header" data-fail="hide">
      <div class="hm-card-b"><b>${esc(i.name)}</b>${C.priceHTML(i.price, "sm")}</div>
    </div>`).join(""), '<button class="btn sm" data-go="wishlist">Wishlist</button>') : "";

  const ach = H.ach || {};
  const close = S.games.filter((g) => { const a = ach[g.appid]; return a && a[1] >= 5 && a[0] < a[1] && a[0] / a[1] >= 0.6; })
    .sort((a, b) => ach[b.appid][0] / ach[b.appid][1] - ach[a.appid][0] / ach[a.appid][1]).slice(0, 10);
  const achHTML = close.length ? row("Almost there", "achievements you're close to finishing", close.map((g) => {
    const [got, all] = ach[g.appid];
    const pct = Math.round((100 * got) / all);
    return `<div class="hm-card" data-open="${g.appid}" role="button" tabindex="0">
      <img alt="" loading="lazy" src="/art/${g.appid}/header" data-fail="hide">
      <div class="hm-card-b"><b>${esc(C.gname(g.name))}</b><small>${got} of ${all} · ${all - got} to go</small>
        <span class="hm-bar"><i style="width:${pct}%"></i></span></div></div>`;
  }).join("")) : "";

  if (!H.pick || !S.games.some((g) => g.appid === H.pick)) H.pick = pickRandom();
  const p = S.games.find((g) => g.appid === H.pick);
  const pickHTML = p ? `<section class="hm-row"><div class="hm-row-head"><h2>Something different</h2><small>from your installed games you've barely played</small></div>
    <div class="hm-pick" data-open="${p.appid}">
      <img class="hm-pick-art" alt="" src="/art/${p.appid}/hero" data-fail="hide">
      <img class="hm-pick-cover" alt="" src="/art/${p.appid}/portrait" data-fallback="/art/${p.appid}/header">
      <div class="hm-pick-b"><h3>${esc(C.gname(p.name))}</h3>
        <p>${p.playtime ? `${C.fmtPlay(p.playtime)} so far` : "Never played"}${p.size ? ` · ${C.fmtSize(p.size)}` : ""}</p>
        <div class="hm-acts"><button class="btn primary" data-play="${p.appid}">${ICON.play}Play</button>
          <button class="btn" data-shuffle><svg viewBox="0 0 24 24"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg>Another one</button></div></div>
    </div></section>` : "";

  el().innerHTML = `
    <div class="page-head hm-head"><div><h1>${esc(greeting())}</h1>
      <span class="scan">${new Date().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</span></div>
      <div class="spacer"></div><div class="hm-pills">${pills}</div></div>
    ${heroHTML(top, more)}
    ${updHTML}${frHTML}${wishHTML}${achHTML}${pickHTML}
    <p class="hm-tip">Tip: press <kbd>Ctrl</kbd> <kbd>K</kbd> anywhere to jump to a game, a place or a setting.</p>`;
  C.markLoaded && C.markLoaded(el());
}

function bind() {
  el().addEventListener("click", (e) => {
    const t = e.target;
    const play = t.closest("[data-play]");
    if (play) { e.stopPropagation(); return C.launch(+play.dataset.play); }
    const up = t.closest("[data-update]");
    if (up) { e.stopPropagation(); return C.updateGames([+up.dataset.update]); }
    if (t.closest("[data-update-all]")) return C.updateGames(S.games.filter((g) => g.installed && g.update_pending && !g.download).map((g) => g.appid));
    if (t.closest("[data-shuffle]")) { e.stopPropagation(); H.pick = pickRandom(); return render(); }
    const go = t.closest("[data-go]");
    if (go) return C.go(go.dataset.go);
    const fr = t.closest("[data-sid]");
    if (fr) return C.go(`profile/${fr.dataset.sid}`);
    const st = t.closest("[data-store]");
    if (st) return C.go(`store/app/${st.dataset.store}`);
    const op = t.closest("[data-open], .hm-hero[data-app]");
    if (op) { const id = +(op.dataset.open || op.dataset.app); C.library.openDetail(id); }
  });
  el().addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("[role=button]")) e.target.click(); });
}

C.views.home = {
  placeholder: "Search your library",
  show() { render(); load(); },
  search(q, enter) { if (!q.trim()) return; C.views.library.search(q, enter); C.go("library"); },
  refresh() { C.library.load(true).then(render); return load(); },
  init: bind,
  render: () => { if (C.route.tab === "home") render(); },
};
})();
