/* Stats tab: how much you play. Sessions are recorded by Cinder; totals come from Steam. */
(() => {
"use strict";
const { $, esc, S } = C;
const el = () => $("#view-stats");
const T = { data: null };

const hm = (m) => {
  m = Math.round(m || 0);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h >= 100 ? `${h.toLocaleString()}h` : `${h}h ${m % 60 ? `${m % 60}m` : ""}`.trim();
};
const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// ---------- play calendar: a year of days, darker the more you played ----------
function calendar(d) {
  const cal = d.calendar || {};
  const today = new Date(); today.setHours(12, 0, 0, 0);
  // Start on the Monday 52 weeks back, end today.
  const start = new Date(today);
  start.setDate(start.getDate() - 7 * 52 - ((today.getDay() + 6) % 7));
  const vals = Object.values(cal).map((v) => v[0]).sort((a, b) => a - b);
  // Levels from your own spread of days, so light and heavy players both get a useful range.
  const q = (p) => vals.length ? vals[Math.min(vals.length - 1, Math.floor(p * vals.length))] : 1;
  const cut = [q(0.25), q(0.5), q(0.75)];
  const level = (m) => (!m ? 0 : m <= cut[0] ? 1 : m <= cut[1] ? 2 : m <= cut[2] ? 3 : 4);
  let cols = "", months = "", total = 0, days = 0, lastMonth = -1, col = 0;
  for (const day = new Date(start); day <= today; col++) {
    let cells = "";
    for (let r = 0; r < 7; r++, day.setDate(day.getDate() + 1)) {
      if (day > today) { cells += '<i class="cal-pad"></i>'; continue; }
      const k = ymd(day);
      const v = cal[k];
      const m = v ? v[0] : 0;
      if (m) { total += m; days++; }
      if (r === 0 && day.getMonth() !== lastMonth) {
        lastMonth = day.getMonth();
        months += `<span style="grid-column:${col + 1}">${day.toLocaleDateString([], { month: "short" })}</span>`;
      }
      cells += `<i class="l${level(m)}${k === ymd(today) ? " today" : ""}" data-day="${k}"></i>`;
    }
    cols += `<div class="cal-col">${cells}</div>`;
  }
  return `<section class="psection cal-sec"><div class="cal-head"><h2>Play calendar</h2>
      <small>${days ? `${hm(total)} over ${days} day${days === 1 ? "" : "s"} in the past year` : "Your days fill in as you play"}</small></div>
    <div class="cal-wrap">
      <div class="cal-dow"><span></span><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span></div>
      <div class="cal-main"><div class="cal-months" style="grid-template-columns:repeat(${col}, 1fr)">${months}</div>
        <div class="cal-grid">${cols}</div></div>
    </div>
    <div class="cal-foot"><span class="cal-key">Less <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> More</span>
      <span class="cal-tip" id="cal-tip">Point at a day to see what you played. Click to keep it.</span></div>
    <div class="cal-day" id="cal-day" hidden></div>
  </section>`;
}
function dayText(k) {
  const v = (T.data.calendar || {})[k];
  const when = new Date(k + "T12:00").toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  if (!v) return { when, line: "No play", games: [] };
  const names = T.data.names || {};
  return { when, line: hm(v[0]), games: v[1].map(([a, m]) => ({ appid: a, name: names[a] || `App ${a}`, m })) };
}
function showDay(k) {
  const box = $("#cal-day");
  if (!box) return;
  const t = dayText(k);
  box.hidden = false;
  box.innerHTML = `<div class="cal-day-h"><b>${esc(t.when)}</b><span>${esc(t.line)}</span></div>
    ${t.games.length ? `<div class="st-sess">${t.games.map((g) => `<button class="st-srow" data-app="${g.appid}"><span>${esc(C.gname(g.name))}</span><small></small><b>${hm(g.m)}</b></button>`).join("")}</div>` : ""}`;
  el().querySelectorAll(".cal-grid i.sel").forEach((x) => x.classList.remove("sel"));
  const cell = el().querySelector(`.cal-grid i[data-day="${k}"]`);
  if (cell) cell.classList.add("sel");
}

async function load() {
  if (!T.data) el().innerHTML = C.loading("Adding up your play time…");
  try {
    T.data = await C.api("/api/stats");
    if (C.route.tab === "stats") render();
  } catch (e) { if (!T.data) el().innerHTML = C.failed(e.message); }
}

// One series, one hue (the theme accent): thin bars, rounded tops on the baseline, hover tips.
function bars(values, labels, tips, opts = {}) {
  const w = 1000, h = opts.h || 160, n = values.length, gap = opts.gap ?? 4;
  const max = Math.max(...values, 1);
  const bw = (w - gap * (n - 1)) / n;
  const rects = values.map((v, i) => {
    const bh = v ? Math.max(4, (v / max) * (h - 8)) : 0;
    const x = i * (bw + gap), y = h - bh;
    return `<g class="bar-hit" data-tip="${esc(tips[i])}"><rect class="hit" x="${x}" y="0" width="${bw + gap}" height="${h}"/>
      ${bh ? `<path class="b${opts.hot && opts.hot(i) ? " hot" : ""}" d="M${x},${h} V${y + 4} q0,-4 4,-4 h${Math.max(0, bw - 8)} q4,0 4,4 V${h} Z"/>` : ""}</g>`;
  }).join("");
  const lab = labels.map((l, i) => (l ? `<span style="left:${((i + 0.5) / n) * 100}%">${esc(l)}</span>` : "")).join("");
  return `<div class="chart"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${esc(opts.label || "")}">
      <line class="base" x1="0" y1="${h - 0.5}" x2="${w}" y2="${h - 0.5}"/>${rects}</svg>
    <div class="chart-x">${lab}</div><div class="chart-tip" hidden></div></div>`;
}

function topList(rows, max) {
  if (!rows.length) return '<div class="st-empty">Nothing yet.</div>';
  return `<div class="st-top">${rows.map((r) => `
    <button class="st-row" data-app="${r.appid}">
      <img alt="" loading="lazy" src="/art/${r.appid}/header" data-fail="hide">
      <span class="st-name">${esc(C.gname(r.name))}</span>
      <span class="st-bar"><i style="width:${Math.max(2, (100 * r.minutes) / max)}%"></i></span>
      <b>${hm(r.minutes)}</b>
    </button>`).join("")}</div>`;
}

function render() {
  const d = T.data;
  const n = new Date();
  const today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
  const metaCounts = {};
  for (const m of Object.values(S.meta || {})) if (m.status) metaCounts[m.status] = (metaCounts[m.status] || 0) + 1;
  const pct = d.library_count ? Math.round((100 * d.played_count) / d.library_count) : 0;
  const dayLabels = d.days.map((x, i) => (i % 5 === 4 || i === 29 ? new Date(x.date + "T12:00").toLocaleDateString([], { month: "short", day: "numeric" }) : ""));
  const dayTips = d.days.map((x) => `${new Date(x.date + "T12:00").toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}: ${x.minutes ? hm(x.minutes) : "no play"}`);
  const fresh = !d.sessions;
  el().innerHTML = `
    <div class="page-head"><h1>Stats</h1>
      <span class="scan">${d.tracking_since ? `Cinder has tracked your sessions since ${C.fmtDate(d.tracking_since)}` : "Cinder starts tracking from your next game"}</span>
      <div class="spacer"></div><button class="btn sm primary" data-year>✨ Year in review</button></div>
    <div class="pstats st-kpis">
      <div class="pstat"><span>This week</span><b>${hm(d.week)}</b><small>last 7 days</small></div>
      <div class="pstat"><span>Last 30 days</span><b>${hm(d.month)}</b><small>${d.days.filter((x) => x.minutes).length} days played</small></div>
      <div class="pstat"><span>Last 2 weeks</span><b>${hm(d.two_weeks_steam)}</b><small>according to Steam</small></div>
      <div class="pstat"><span>All time</span><b>${hm(d.total)}</b><small>across ${d.played_count} games</small></div>
      <div class="pstat"><span>Streak</span><b>${d.streak} day${d.streak === 1 ? "" : "s"}</b><small>best ${d.best_streak}</small></div>
    </div>
    ${calendar(d)}
    <section class="psection"><h2>Last 30 days</h2>
      ${fresh ? '<div class="st-empty">Play something and your days fill in here.</div>'
        : bars(d.days.map((x) => x.minutes), dayLabels, dayTips, { label: "Minutes played per day, last 30 days", hot: (i) => d.days[i].date === today })}
    </section>
    <div class="st-cols">
      <section class="psection"><h2>Most played lately</h2>${topList(d.recent_top, Math.max(1, ...d.recent_top.map((r) => r.minutes)))}</section>
      <section class="psection"><h2>Most played ever</h2>${topList(d.all_top, Math.max(1, ...d.all_top.map((r) => r.minutes)))}</section>
    </div>
    ${fresh ? "" : `<div class="st-cols">
      <section class="psection"><h2>By day of the week</h2>
        ${bars(d.weekday, DOW, d.weekday.map((m, i) => `${DOW[i]}: ${hm(m)}`), { h: 120, gap: 14, label: "Minutes by weekday" })}</section>
      <section class="psection"><h2>By time of day</h2>
        ${bars(d.hours, d.hours.map((_, i) => (i % 6 === 0 ? (i === 0 ? "12am" : i === 12 ? "12pm" : i < 12 ? `${i}am` : `${i - 12}pm`) : "")),
          d.hours.map((m, i) => `${i === 0 ? 12 : i > 12 ? i - 12 : i}${i < 12 ? "am" : "pm"}: ${hm(m)}`), { h: 120, gap: 3, label: "Minutes by hour" })}</section>
    </div>`}
    <div class="st-cols">
      <section class="psection"><h2>Your library</h2>
        <div class="st-lib"><div class="st-ring" style="--p:${pct}"><b>${pct}%</b><small>played</small></div>
          <div><p><b>${d.played_count}</b> of ${d.library_count} games played</p>
            ${C.STATUSES.map(([k, l]) => `<p class="st-st"><span>${l}</span><b>${metaCounts[k] || 0}</b></p>`).join("")}
            ${d.longest ? `<p class="st-long">Longest session: <b>${hm(d.longest.minutes)}</b> of ${esc(C.gname(d.longest.name))} on ${C.fmtDate(d.longest.date)}</p>` : ""}
          </div></div></section>
      <section class="psection"><h2>Recent sessions</h2>
        ${d.recent.length ? `<div class="st-sess">${d.recent.map((r) => `
          <button class="st-srow" data-app="${r.appid}"><span>${esc(C.gname(r.name))}</span><small>${C.fmtAgo(r.start)}</small><b>${hm(r.minutes)}</b></button>`).join("")}</div>`
          : '<div class="st-empty">Your sessions show up here.</div>'}</section>
    </div>`;
}

function bind() {
  el().addEventListener("click", (e) => {
    const a = e.target.closest("[data-app]");
    if (a) { const id = +a.dataset.app; C.go("library"); setTimeout(() => C.library.openDetail(id), 50); }
    if (e.target.closest("[data-retry]")) load();
    if (e.target.closest("[data-year]")) C.review.open();
  });
  // Hover tips for the bars (bigger hit area than the bar itself).
  el().addEventListener("mousemove", (e) => {
    const g = e.target.closest(".bar-hit");
    const chart = e.target.closest(".chart");
    el().querySelectorAll(".chart-tip").forEach((t) => { if (!chart || t.parentNode !== chart) t.hidden = true; });
    if (!g || !chart) return;
    const tip = chart.querySelector(".chart-tip");
    const r = chart.getBoundingClientRect();
    tip.textContent = g.dataset.tip;
    tip.hidden = false;
    tip.style.left = `${Math.min(r.width - 10, Math.max(10, e.clientX - r.left))}px`;
  });
  el().addEventListener("mouseleave", () => el().querySelectorAll(".chart-tip").forEach((t) => (t.hidden = true)));
  // Play calendar: point at a day for a summary, click to list its games.
  el().addEventListener("mouseover", (e) => {
    const c = e.target.closest(".cal-grid i[data-day]");
    const tip = $("#cal-tip");
    if (!c || !tip) return;
    const t = dayText(c.dataset.day);
    tip.textContent = `${t.when}: ${t.line}${t.games.length ? ` · ${t.games.slice(0, 3).map((g) => C.gname(g.name)).join(", ")}${t.games.length > 3 ? "…" : ""}` : ""}`;
  });
  el().addEventListener("click", (e) => { const c = e.target.closest(".cal-grid i[data-day]"); if (c) showDay(c.dataset.day); });
}

C.views.stats = {
  placeholder: "Search your library",
  show() { if (T.data) render(); load(); },
  search(q, enter) { if (!q.trim()) return; C.views.library.search(q, enter); C.go("library"); },
  refresh() { return load(); },
  init: bind,
};
})();
