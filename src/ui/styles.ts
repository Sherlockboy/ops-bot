export const CSS = `
:root {
  --bg: #f7f7f5; --panel: #fff; --text: #1d1d1b; --muted: #6b6b66; --line: #e4e4df;
  --accent: #2f5bea; --accent-text: #fff; --good: #1a7f4b; --warn: #a15c00; --bad: #b42318;
  --radius: 8px; --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
@media (prefers-color-scheme: dark) {
  :root { --bg: #151514; --panel: #1e1e1c; --text: #ececea; --muted: #9a9a94; --line: #30302d;
    --accent: #6d8cff; --accent-text: #0d0d0c; --good: #4cc38a; --warn: #f0a243; --bad: #ff6b5e; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text);
  font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
header.top { display: flex; align-items: center; gap: 24px; padding: 12px 24px;
  border-bottom: 1px solid var(--line); background: var(--panel); }
header.top .brand { font-weight: 650; color: var(--text); }
header.top nav { display: flex; gap: 4px; flex: 1; }
header.top nav a { color: var(--muted); padding: 6px 10px; border-radius: 6px; }
header.top nav a.on, header.top nav a:hover { color: var(--text); background: var(--bg); text-decoration: none; }
main { max-width: 1080px; margin: 0 auto; padding: 28px 24px 64px; }
h1 { font-size: 22px; margin: 0 0 4px; }
h2 { font-size: 16px; margin: 0 0 12px; }
p.sub { color: var(--muted); margin: 0 0 24px; }
.grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
.card { background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); padding: 18px 20px; margin-bottom: 16px; }
.card > h2:first-child { margin-top: 0; }
.stat .label { color: var(--muted); font-size: 13px; }
.stat .value { font-size: 24px; font-weight: 650; margin-top: 2px; }
.bar { height: 6px; background: var(--line); border-radius: 3px; overflow: hidden; margin-top: 10px; }
.bar > span { display: block; height: 100%; background: var(--accent); }
.bar.warn > span { background: var(--warn); } .bar.bad > span { background: var(--bad); }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { color: var(--muted); font-weight: 500; font-size: 13px; }
tr:last-child td { border-bottom: 0; }
td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
.badge { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 12px;
  border: 1px solid var(--line); color: var(--muted); white-space: nowrap; }
.badge.good { color: var(--good); border-color: currentColor; }
.badge.warn { color: var(--warn); border-color: currentColor; }
.badge.bad { color: var(--bad); border-color: currentColor; }
.badge.accent { color: var(--accent); border-color: currentColor; }
.muted { color: var(--muted); }
.small { font-size: 13px; }
.row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.between { justify-content: space-between; }
form.stack { display: grid; gap: 14px; max-width: 640px; }
label { display: grid; gap: 4px; font-size: 13px; color: var(--muted); }
label > span.hint { font-size: 12px; }
input, select, textarea { font: inherit; color: var(--text); background: var(--panel);
  border: 1px solid var(--line); border-radius: 6px; padding: 8px 10px; width: 100%; }
textarea { min-height: 96px; resize: vertical; }
input:focus, select:focus, textarea:focus { outline: 2px solid var(--accent); outline-offset: -1px; }
button, .button { font: inherit; font-weight: 550; cursor: pointer; border-radius: 6px; padding: 8px 14px;
  border: 1px solid var(--accent); background: var(--accent); color: var(--accent-text); display: inline-block; }
button.ghost, .button.ghost { background: transparent; color: var(--text); border-color: var(--line); }
button.danger { background: transparent; color: var(--bad); border-color: currentColor; }
button:disabled { opacity: .5; cursor: default; }
.htmx-request button, button.htmx-request { opacity: .6; cursor: progress; }
pre, code { font-family: var(--mono); font-size: 13px; }
pre.box { background: var(--bg); border: 1px solid var(--line); border-radius: 6px; padding: 12px 14px;
  white-space: pre-wrap; word-break: break-word; margin: 0; max-height: 520px; overflow: auto; }
.flash { padding: 10px 14px; border-radius: var(--radius); margin-bottom: 16px; border: 1px solid currentColor; }
.flash.good { color: var(--good); } .flash.bad { color: var(--bad); }
.empty { color: var(--muted); padding: 18px 0; text-align: center; }
.steps { display: grid; gap: 2px; align-content: start; }
.steps a { display: flex; gap: 10px; align-items: center; color: var(--muted); padding: 8px 10px; border-radius: 6px; }
.steps a.on { background: var(--panel); color: var(--text); border: 1px solid var(--line); }
.steps .dot { width: 22px; height: 22px; border-radius: 50%; border: 1px solid var(--line); display: grid;
  place-items: center; font-size: 12px; flex: none; }
.steps .done .dot { background: var(--good); border-color: var(--good); color: #fff; }
.wizard { display: grid; grid-template-columns: 220px 1fr; gap: 28px; }
@media (max-width: 760px) { .wizard { grid-template-columns: 1fr; } header.top nav { overflow-x: auto; } }
.result { margin-top: 8px; font-size: 13px; }
.result.good { color: var(--good); } .result.bad { color: var(--bad); }
`;
