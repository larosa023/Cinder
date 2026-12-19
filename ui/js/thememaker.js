/* Theme maker: build your own theme with a live preview.

   It opens as a drawer on the right, so the rest of Cinder is the preview. Every change
   is applied straight away through a <style> at the end of <head>; Save writes a theme
   file to your themes folder, Export copies it somewhere to share, Import adds someone
   else's. A background picture is stored inside the theme file itself. */
(() => {
"use strict";
const { $, $$, esc, S } = C;

const COLORS = [
  ["--bg", "Background"], ["--bg-elev", "Title bar and raised areas"], ["--surface", "Panels and cards"],
  ["--surface-hover", "Panels when you point at them"], ["--border", "Borders"], ["--text", "Text"],
  ["--text-dim", "Quieter text"], ["--accent", "Accent"], ["--danger", "Warnings"], ["--ok", "Good news"],
];
const FONTS = {
  segoe: ["Segoe", '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif'],
  bahnschrift: ["Bahnschrift", 'Bahnschrift, "Segoe UI", system-ui, sans-serif'],
  cascadia: ["Cascadia", '"Cascadia Code", "Cascadia Mono", Consolas, monospace'],
  georgia: ["Georgia", 'Georgia, "Times New Roman", serif'],
  trebuchet: ["Trebuchet", '"Trebuchet MS", "Segoe UI", sans-serif'],
  verdana: ["Verdana", 'Verdana, "Segoe UI", sans-serif'],
  system: ["System", 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'],
};
const T = { open: false, editing: "", st: null, live: null, undo: null };

// ---------- colour helpers ----------
const hex2rgb = (h) => { const m = String(h).replace("#", "").match(/^([0-9a-f]{6})$/i); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const rgb2hex = (r, g, b) => "#" + [r, g, b].map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("");
function toHex(css) {
  css = String(css || "").trim();
  if (/^#[0-9a-f]{6}$/i.test(css)) return css.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(css)) return "#" + css.slice(1).split("").map((c) => c + c).join("").toLowerCase();
  const m = css.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (m) return rgb2hex(+m[1], +m[2], +m[3]);
  // Anything else (color-mix, names): let the browser work it out.
  const probe = document.createElement("i");
  probe.style.color = css;
  document.body.appendChild(probe);
  const out = getComputedStyle(probe).color;
  probe.remove();
  const n = out.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  return n ? rgb2hex(+n[1], +n[2], +n[3]) : "#808080";
}
const mix = (a, b, t) => { const x = hex2rgb(a), y = hex2rgb(b); return rgb2hex(...x.map((v, i) => v + (y[i] - v) * t)); };
const lum = (h) => { const [r, g, b] = hex2rgb(h).map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

/** Every colour a theme needs, from one background colour and one accent. */
function derive(base, acc, light) {
  if (light) {
    const bg = mix(base, "#ffffff", 0.9);
    return { "--bg": bg, "--bg-elev": "#ffffff", "--surface": "#ffffff", "--surface-hover": mix(bg, base, 0.12),
      "--border": mix(bg, base, 0.22), "--text": mix("#10131a", base, 0.15), "--text-dim": mix("#667085", base, 0.25),
      "--accent": acc, "--danger": "#e5484d", "--ok": "#1f9d61" };
  }
  const bg = mix(base, "#05060a", 0.82);
  return { "--bg": bg, "--bg-elev": mix(bg, base, 0.1), "--surface": mix(bg, base, 0.16), "--surface-hover": mix(bg, base, 0.24),
    "--border": mix(bg, base, 0.3), "--text": mix("#eef1f6", base, 0.08), "--text-dim": mix("#8d95a8", base, 0.25),
    "--accent": acc, "--danger": "#ff5d6c", "--ok": "#3ddc97" };
}

function fromPage() {
  const cs = getComputedStyle(document.documentElement);
  const colors = {};
  for (const [k] of COLORS) colors[k] = toHex(cs.getPropertyValue(k));
  const font = Object.keys(FONTS).find((k) => FONTS[k][1] === cs.getPropertyValue("--font").trim()) || "segoe";
  return { name: "", colors, font, radius: parseInt(cs.getPropertyValue("--radius"), 10) || 12, img: "", dim: 55, blur: 0 };
}

// ---------- the theme file ----------
function css(st) {
  const c = st.colors;
  const light = lum(c["--bg"]) > 0.45;
  const r = Math.max(0, Math.min(24, +st.radius || 0));
  const lines = COLORS.map(([k]) => `  ${k}: ${c[k]};`);
  lines.push(`  --accent-text: ${C.style.contrastText(c["--accent"])};`);
  lines.push(`  --shadow: ${light ? "rgba(20,30,60,.14)" : "rgba(0,0,0,.45)"};`);
  lines.push(`  --radius: ${r}px;`, `  --card-radius: ${Math.max(0, r - 2)}px;`, `  --panel-radius: ${Math.round(r * 1.35)}px;`);
  lines.push(`  --font: ${FONTS[st.font] ? FONTS[st.font][1] : FONTS.segoe[1]};`);
  let out = `/*
  @name   ${(st.name || "My theme").replace(/\*\//g, "")}
  @author ${((S.user && S.user.name) || "me").replace(/\*\//g, "")}
  @swatch ${c["--bg"]} ${c["--surface"]} ${c["--accent"]}
*/
:root {
  color-scheme: ${light ? "light" : "dark"};
${lines.join("\n")}
}
`;
  if (light) out += `.overlay { background: rgba(240,243,250,.6); }\n.hero::after { background: linear-gradient(transparent 30%, var(--bg-elev)); }\n`;
  if (st.img) {
    const fade = `rgba(${hex2rgb(c["--bg"]).join(", ")}, ${(st.dim / 100).toFixed(2)})`;   // fades the picture into the background colour
    out += `html::before { content: ""; position: fixed; inset: ${st.blur ? -st.blur * 2 : 0}px; z-index: -2; pointer-events: none;
  background: linear-gradient(${fade}, ${fade}), url("${st.img}") center / cover no-repeat;${st.blur ? ` filter: blur(${st.blur}px);` : ""} }
body { background: transparent; }
.titlebar, .sidebar { background: color-mix(in srgb, var(--bg-elev) 80%, transparent); }
`;
  }
  out += `/* cinder-maker ${JSON.stringify({ font: st.font, radius: r, dim: st.dim, blur: st.blur })} */\n`;
  return out;
}

/** Read a theme file back into maker settings (for "Edit this theme"). */
function parse(text, name) {
  const st = fromPage();
  st.name = name;
  for (const [k] of COLORS) {
    const m = text.match(new RegExp(`${k.replace(/-/g, "\\-")}\\s*:\\s*([^;]+);`));
    if (m) st.colors[k] = toHex(m[1]);
  }
  const mk = text.match(/cinder-maker (\{.*?\}) \*\//);
  if (mk) { try { Object.assign(st, JSON.parse(mk[1])); } catch { /* older file */ } }
  const img = text.match(/url\("(data:image\/[^"]+)"\)/);
  st.img = img ? img[1] : "";
  return st;
}

// ---------- drawer ----------
function render() {
  const st = T.st;
  const mine = T.editing && (S.themes.find((t) => t.id === T.editing) || {}).mine;
  $("#tmaker").innerHTML = `
    <div class="tm-head"><h2>${T.editing ? "Edit theme" : "Make a theme"}</h2>
      <button class="icon-btn" data-tm="cancel" title="Close without saving"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="tm-body">
      <label class="tm-field"><span>Name</span><input class="text" id="tm-name" maxlength="40" placeholder="My theme" value="${esc(st.name)}"></label>
      <section class="tm-sec"><h4>Quick start</h4>
        <p class="tm-hint">Pick a main colour and an accent, and Cinder fills in the rest.</p>
        <div class="tm-quick"><label title="Main colour"><input type="color" id="tm-q-base" value="${st.colors["--surface"]}"></label>
          <label title="Accent"><input type="color" id="tm-q-acc" value="${st.colors["--accent"]}"></label>
          <button class="btn sm" data-tm="dark">Dark</button><button class="btn sm" data-tm="light">Light</button></div>
      </section>
      <section class="tm-sec"><h4>Colours</h4>
        ${COLORS.map(([k, l]) => `<label class="tm-color"><input type="color" data-col="${k}" value="${st.colors[k]}"><span>${l}</span><code>${st.colors[k]}</code></label>`).join("")}
      </section>
      <section class="tm-sec"><h4>Shape and type</h4>
        <label class="tm-field"><span>Font</span><select id="tm-font">${Object.entries(FONTS).map(([k, [l, f]]) =>
          `<option value="${k}" style="font-family:${esc(f)}"${k === st.font ? " selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="tm-field"><span>Corners <b id="tm-radius-v">${st.radius}px</b></span><input type="range" id="tm-radius" min="0" max="24" value="${st.radius}"></label>
      </section>
      <section class="tm-sec"><h4>Background picture</h4>
        <div class="tm-img${st.img ? " has" : ""}" style="${st.img ? `background-image:url('${st.img}')` : ""}">
          ${st.img ? "" : "<span>None</span>"}</div>
        <div class="btns"><button class="btn sm" data-tm="img">${st.img ? "Change…" : "Choose a picture…"}</button>${st.img ? '<button class="btn sm" data-tm="noimg">Remove</button>' : ""}</div>
        <label class="tm-field"${st.img ? "" : " hidden"}><span>Fade into the background <b id="tm-dim-v">${st.dim}%</b></span><input type="range" id="tm-dim" min="0" max="90" value="${st.dim}"></label>
        <label class="tm-field"${st.img ? "" : " hidden"}><span>Blur <b id="tm-blur-v">${st.blur}px</b></span><input type="range" id="tm-blur" min="0" max="40" value="${st.blur}"></label>
        <input type="file" id="tm-file" accept="image/*" hidden>
      </section>
    </div>
    <div class="tm-foot">
      ${mine ? '<button class="btn sm danger" data-tm="delete">Delete</button>' : ""}
      ${T.editing ? '<button class="btn sm" data-tm="export">Export…</button>' : ""}
      <div class="spacer"></div>
      <button class="btn sm" data-tm="cancel">Cancel</button>
      <button class="btn sm primary" data-tm="save">Save theme</button>
    </div>`;
}

function preview() {
  if (!T.live) { T.live = document.createElement("style"); T.live.id = "tm-live"; document.head.appendChild(T.live); }
  T.live.textContent = css(T.st);
}

function open(editId) {
  T.undo = { theme: S.config.theme, accent: C.style.get().accent };
  T.editing = "";
  T.st = fromPage();
  T.st.name = "";
  const finish = () => {
    T.open = true;
    C.closeOverlays();
    $("#tmaker").hidden = false;
    document.body.classList.add("tm-on");
    render();
    preview();
  };
  if (editId) {
    C.api("/api/theme", { op: "read", id: editId }).then((r) => {
      const t = S.themes.find((x) => x.id === editId);
      T.editing = editId;
      T.st = parse(r.css, t ? t.name : editId);
      finish();
    }).catch((e) => C.toast(e.message, true));
  } else finish();
}

function close() {
  T.open = false;
  $("#tmaker").hidden = true;
  document.body.classList.remove("tm-on");
  if (T.live) { T.live.remove(); T.live = null; }
}

async function save() {
  const name = ($("#tm-name").value || "").trim();
  if (!name) { $("#tm-name").focus(); return C.toast("Give your theme a name first", true); }
  T.st.name = name;
  try {
    // Editing one of yours under the same name replaces it; renamed, the old file goes.
    let r = await C.api("/api/theme", { name, css: css(T.st) });
    const old = T.editing && S.themes.find((t) => t.id === T.editing);
    if (old && old.mine && r.id !== T.editing) r = await C.api("/api/theme", { op: "delete", id: T.editing }).then((x) => ({ ...x, id: r.id })).catch(() => r);
    S.themes = r.themes;
    if (C.style.get().accent) C.style.set("accent", "");   // the accent lives in the theme now
    C.settings.renderThemes();
    C.settings.setTheme(r.id);
    close();
    C.toast(`Saved “${name}”. It's in Settings → Look`);
  } catch (e) { C.toast(e.message, true); }
}

async function exportTheme(id) {
  const t = S.themes.find((x) => x.id === id);
  const fname = `${(t ? t.name : id).replace(/[\\/:*?"<>|]+/g, "")}.css`;
  const api = window.pywebview && window.pywebview.api;
  try {
    if (api && api.save_file) {
      const path = await api.save_file(fname, "theme");
      if (!path) return;
      const r = await C.api("/api/theme", { op: "export", id, path });
      C.toast(`Exported to ${r.path}`);
      return;
    }
    const r = await C.api("/api/theme", { op: "read", id });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([r.css], { type: "text/css" }));
    a.download = fname;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch (e) { C.toast(e.message, true); }
}

function importTheme() {
  const inp = document.createElement("input");
  inp.type = "file";
  inp.accept = ".css,text/css";
  inp.onchange = async () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    if (f.size > 4e6) return C.toast("That file is too big for a theme (4 MB max)", true);
    const text = await f.text();
    const name = ((text.slice(0, 600).match(/@name\s+([^\n*]+)/) || [])[1] || f.name.replace(/\.css$/i, "")).trim();
    try {
      const r = await C.api("/api/theme", { name, css: text });
      S.themes = r.themes;
      C.settings.renderThemes();
      C.settings.setTheme(r.id);
      C.toast(`Added “${name}”`);
    } catch (e) { C.toast(e.message, true); }
  };
  inp.click();
}

/** A picture for the background, shrunk to screen size so the theme file stays small. */
function loadPicture(file) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, 1920 / img.width, 1200 / img.height);
    const cv = document.createElement("canvas");
    cv.width = Math.round(img.width * k);
    cv.height = Math.round(img.height * k);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    T.st.img = cv.toDataURL("image/jpeg", 0.82);
    URL.revokeObjectURL(url);
    render();
    preview();
  };
  img.onerror = () => { URL.revokeObjectURL(url); C.toast("Couldn't read that picture", true); };
  img.src = url;
}

function bind() {
  const d = $("#tmaker");
  d.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.col) {
      T.st.colors[t.dataset.col] = t.value;
      t.parentNode.querySelector("code").textContent = t.value;
    } else if (t.id === "tm-radius") { T.st.radius = +t.value; $("#tm-radius-v").textContent = `${t.value}px`; }
    else if (t.id === "tm-dim") { T.st.dim = +t.value; $("#tm-dim-v").textContent = `${t.value}%`; }
    else if (t.id === "tm-blur") { T.st.blur = +t.value; $("#tm-blur-v").textContent = `${t.value}px`; }
    else if (t.id === "tm-name") { T.st.name = t.value; return; }
    else return;
    preview();
  });
  d.addEventListener("change", (e) => {
    if (e.target.id === "tm-font") { T.st.font = e.target.value; preview(); }
    if (e.target.id === "tm-file" && e.target.files[0]) loadPicture(e.target.files[0]);
  });
  d.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-tm]");
    if (!b) return;
    const a = b.dataset.tm;
    if (a === "cancel") return close();
    if (a === "save") return save();
    if (a === "dark" || a === "light") {
      Object.assign(T.st.colors, derive($("#tm-q-base").value, $("#tm-q-acc").value, a === "light"));
      render();
      preview();
    }
    if (a === "img") $("#tm-file").click();
    if (a === "noimg") { T.st.img = ""; render(); preview(); }
    if (a === "export") exportTheme(T.editing);
    if (a === "delete") {
      const t = S.themes.find((x) => x.id === T.editing);
      if (!window.confirm(`Delete the theme “${t ? t.name : T.editing}”? This can't be undone.`)) return;
      try {
        const r = await C.api("/api/theme", { op: "delete", id: T.editing });
        S.themes = r.themes;
        close();
        C.settings.setTheme("midnight");
        C.settings.renderThemes();
        C.toast("Theme deleted");
      } catch (err) { C.toast(err.message, true); }
    }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && T.open && !e.defaultPrevented) close(); });
  $("#tm-new").addEventListener("click", () => open());
  $("#tm-edit").addEventListener("click", () => open(S.config.theme));
  $("#tm-import").addEventListener("click", importTheme);
}

C.themeMaker = { init: bind, open, close, isOpen: () => T.open, exportTheme, importTheme };
})();
