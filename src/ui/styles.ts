// Compact, dark-first styles. Light mode follows the system setting.
export const CSS = `
:root {
  color-scheme: dark;
  --bg: #0f1011; --sidebar: #0b0c0d; --panel: #151618; --hover: #1c1d20; --line: #232428; --line-strong: #2e3035;
  --text: #ecedee; --muted: #8b8e95; --faint: #5d6068;
  --accent: #6b74e0; --accent-hover: #7b83e6; --accent-text: #fff;
  --good: #4cb782; --warn: #e2a33c; --bad: #eb5757; --info: #6b74e0;
  --radius: 6px; --font: "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
}
@media (prefers-color-scheme: light) {
  :root { color-scheme: light;
    --bg: #fcfcfd; --sidebar: #f5f5f6; --panel: #fff; --hover: #f0f0f2; --line: #e9e9ec; --line-strong: #dcdce0;
    --text: #1b1c1f; --muted: #6b6f76; --faint: #a0a3a9; --accent: #5e6ad2; --accent-hover: #5059c9; }
}
* { box-sizing: border-box; }
html, body { height: 100%; }
body { margin: 0; background: var(--bg); color: var(--text); font: 13px/1.5 var(--font); -webkit-font-smoothing: antialiased; }
a { color: inherit; text-decoration: none; }
a.link { color: var(--accent); }
a:hover { color: var(--text); }
a.link:hover { text-decoration: underline; color: var(--accent); }
code { font-family: var(--mono); font-size: 12px; background: var(--hover); padding: 1px 5px; border-radius: 4px; }

/* Shell: sidebar + content */
.shell { display: grid; grid-template-columns: 224px 1fr; min-height: 100%; }
.sidebar { background: var(--sidebar); border-right: 1px solid var(--line); padding: 12px 10px;
  display: flex; flex-direction: column; gap: 2px; position: sticky; top: 0; height: 100vh; }
.brand { display: flex; align-items: center; gap: 8px; padding: 6px 8px 14px; font-weight: 600; }
.brand .mark { width: 18px; height: 18px; border-radius: 5px; background: var(--accent); display: grid; place-items: center;
  color: #fff; font-size: 11px; font-weight: 700; }
.nav-item { display: flex; align-items: center; gap: 9px; padding: 5px 8px; border-radius: 5px; color: var(--muted); font-weight: 500; }
.nav-item svg { width: 15px; height: 15px; flex: none; }
.nav-item:hover, .nav-item.on { background: var(--hover); color: var(--text); }
.nav-item kbd { margin-left: auto; }
.sidebar .spacer { flex: 1; }
.sidebar form button { width: 100%; }
.content { min-width: 0; }
.topbar { height: 44px; display: flex; align-items: center; gap: 8px; padding: 0 20px; border-bottom: 1px solid var(--line);
  position: sticky; top: 0; background: var(--bg); z-index: 5; }
.topbar .crumb { color: var(--muted); }
.topbar .crumb b { color: var(--text); font-weight: 500; }
.topbar .actions { margin-left: auto; display: flex; gap: 6px; align-items: center; }
main { padding: 20px 20px 64px; max-width: 1120px; }

/* Headings and text */
h1 { font-size: 15px; font-weight: 600; margin: 0; }
h2 { font-size: 12px; font-weight: 500; margin: 0; color: var(--muted); }
.sub { color: var(--muted); margin: 2px 0 0; }
.muted { color: var(--muted); } .faint { color: var(--faint); } .small { font-size: 12px; }
.row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.between { justify-content: space-between; }
.page-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 18px; }

/* Panels */
.card { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; margin-bottom: 14px; overflow: hidden; }
.card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 14px;
  border-bottom: 1px solid var(--line); min-height: 40px; }
.card-body { padding: 14px; }
.card-body.flush { padding: 0; }
.grid { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); margin-bottom: 14px; }
.stat { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 12px 14px; }
.stat .label { color: var(--muted); font-size: 12px; }
.stat .value { font-size: 20px; font-weight: 600; margin-top: 2px; letter-spacing: -0.01em; }
.bar { height: 4px; background: var(--line); border-radius: 2px; overflow: hidden; margin-top: 10px; }
.bar > span { display: block; height: 100%; background: var(--accent); }
.bar.warn > span { background: var(--warn); } .bar.bad > span { background: var(--bad); }

/* Lists */
table { width: 100%; border-collapse: collapse; }
th { text-align: left; color: var(--faint); font-weight: 500; font-size: 12px; padding: 8px 14px; border-bottom: 1px solid var(--line); }
td { padding: 0 14px; height: 38px; border-bottom: 1px solid var(--line); vertical-align: middle; }
tbody tr:hover td { background: var(--hover); }
tr:last-child td { border-bottom: 0; }
td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
td.top { vertical-align: top; padding-top: 10px; padding-bottom: 10px; height: auto; }
.title { color: var(--text); font-weight: 500; }
.id { color: var(--faint); font-variant-numeric: tabular-nums; margin-right: 8px; }

/* Status and labels */
.status { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); white-space: nowrap; }
.status i { width: 10px; height: 10px; border-radius: 50%; border: 1.5px solid var(--faint); flex: none; }
.status.open i { border-color: var(--info); }
.status.investigating i, .status.running i, .status.starting i, .status.collecting i {
  border-color: var(--warn); background: conic-gradient(var(--warn) 0 50%, transparent 0); }
.status.reported i, .status.done i { border-color: var(--good); background: var(--good); }
.status.failed i { border-color: var(--bad); background: var(--bad); }
.status.closed i, .status.deleted i { border-color: var(--faint); background: var(--faint); }
.badge { display: inline-flex; align-items: center; gap: 5px; padding: 0 7px; height: 20px; border-radius: 10px; font-size: 11.5px;
  border: 1px solid var(--line-strong); color: var(--muted); white-space: nowrap; }
.badge::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--faint); }
.badge.good::before { background: var(--good); } .badge.warn::before { background: var(--warn); }
.badge.bad::before { background: var(--bad); } .badge.accent::before { background: var(--accent); }
kbd { font-family: var(--font); font-size: 11px; color: var(--faint); border: 1px solid var(--line-strong); border-radius: 4px;
  padding: 0 4px; min-width: 16px; text-align: center; line-height: 16px; }

/* Forms */
form.stack { display: grid; gap: 12px; max-width: 600px; }
label { display: grid; gap: 5px; font-size: 12px; color: var(--muted); font-weight: 500; }
label > .hint { font-weight: 400; color: var(--faint); }
label.check { display: flex; gap: 8px; align-items: center; color: var(--text); font-weight: 400; font-size: 13px; }
input, select, textarea { font: inherit; color: var(--text); background: var(--bg); border: 1px solid var(--line-strong);
  border-radius: var(--radius); padding: 5px 9px; width: 100%; min-height: 30px; }
textarea { min-height: 84px; resize: vertical; line-height: 1.5; }
input::placeholder, textarea::placeholder { color: var(--faint); }
input:focus, select:focus, textarea:focus { outline: none; border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 25%, transparent); }
input[type=checkbox] { width: auto; min-height: 0; accent-color: var(--accent); }
button, .button { font: inherit; font-weight: 500; cursor: pointer; border-radius: var(--radius); padding: 0 11px; height: 28px;
  display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--accent); background: var(--accent);
  color: var(--accent-text); white-space: nowrap; }
button:hover, .button:hover { background: var(--accent-hover); color: var(--accent-text); }
button.ghost, .button.ghost { background: transparent; color: var(--text); border-color: var(--line-strong); }
button.ghost:hover, .button.ghost:hover { background: var(--hover); color: var(--text); }
button.plain { background: transparent; border-color: transparent; color: var(--muted); }
button.plain:hover { background: var(--hover); color: var(--text); }
button.danger { background: transparent; color: var(--bad); border-color: var(--line-strong); }
button.danger:hover { background: color-mix(in srgb, var(--bad) 12%, transparent); color: var(--bad); }
button svg, .button svg { width: 15px; height: 15px; flex: none; }
.sidebar form button { justify-content: flex-start; padding: 0 8px; font-weight: 500; }
button:disabled { opacity: .45; cursor: default; }
.htmx-request button, button.htmx-request { opacity: .6; cursor: progress; }
.toolbar { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
.toolbar input, .toolbar select { width: auto; }
.toolbar input[name=q] { flex: 1; min-width: 220px; }

/* Content blocks */
pre { font-family: var(--mono); font-size: 12px; }
pre.box { background: var(--bg); border: 1px solid var(--line); border-radius: var(--radius); padding: 12px 14px;
  white-space: pre-wrap; word-break: break-word; margin: 0; max-height: 560px; overflow: auto; line-height: 1.6; }
.flash { padding: 8px 12px; border-radius: var(--radius); margin-bottom: 14px; border: 1px solid var(--line-strong);
  display: flex; gap: 8px; align-items: center; background: var(--panel); }
.flash::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: var(--good); flex: none; }
.flash.bad::before { background: var(--bad); }
.empty { color: var(--faint); padding: 28px 14px; text-align: center; }
.result { font-size: 12px; } .result.good { color: var(--good); } .result.bad { color: var(--bad); }
ol.steps-text { margin: 0 0 14px; padding-left: 18px; color: var(--muted); }
ol.steps-text li { margin: 2px 0; }

/* A field with a Test button beside it */
.inline { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: start; }
.inline .test { padding-top: 23px; display: grid; justify-items: end; gap: 4px; max-width: 260px; }
.inline .test .result { text-align: right; }

/* Wizard steps in the sidebar */
.step { display: flex; align-items: center; gap: 9px; padding: 5px 8px; border-radius: 5px; color: var(--muted); font-weight: 500; }
.step:hover, .step.on { background: var(--hover); color: var(--text); }
.step .dot { width: 14px; height: 14px; border-radius: 50%; border: 1.5px solid var(--faint); flex: none; display: grid;
  place-items: center; font-size: 9px; color: transparent; }
.step.done .dot { background: var(--good); border-color: var(--good); color: #fff; }
.step.on:not(.done) .dot { border-color: var(--accent); }
.step .opt { margin-left: auto; font-size: 11px; color: var(--faint); font-weight: 400; }

/* Small screens: the sidebar becomes a scrolling top strip, lists scroll sideways */
@media (max-width: 760px) {
  .shell { display: block; }
  .sidebar { position: static; height: auto; flex-direction: row; align-items: center; overflow-x: auto; padding: 8px;
    border-right: 0; border-bottom: 1px solid var(--line); }
  .brand { padding: 0 8px 0 4px; white-space: nowrap; }
  .nav-item, .step, .sidebar form button { white-space: nowrap; flex: none; width: auto; }
  .sidebar .spacer, .nav-item kbd, .step .opt { display: none; }
  .topbar { position: static; padding: 0 14px; }
  main { padding: 14px 14px 48px; }
  .card-body.flush { overflow-x: auto; }
  td { white-space: nowrap; }
  td.top { white-space: normal; min-width: 220px; }
  .inline { grid-template-columns: 1fr; } .inline .test { padding-top: 0; justify-items: start; }
}
`;

/** Keyboard shortcuts: "g" then a letter to jump, "/" to focus search. */
export const SHORTCUTS_JS = `
(() => {
  let g = 0;
  document.addEventListener("keydown", (e) => {
    const t = e.target;
    if (e.metaKey || e.ctrlKey || e.altKey || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) return;
    if (e.key === "/") { const q = document.querySelector("input[name=q]"); if (q) { e.preventDefault(); q.focus(); } return; }
    if (e.key === "g") { g = Date.now(); return; }
    if (Date.now() - g > 1000) return;
    const a = document.querySelector('[data-key="' + e.key + '"]');
    if (a) { g = 0; a.click(); }
  });
})();
`;
