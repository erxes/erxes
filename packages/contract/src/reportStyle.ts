/**
 * The colour of each series of an assistant chart, in order, as CSS for light and dark. The
 * order is fixed: neighbours stay apart for colour-blind readers, so a seventh series reuses
 * the first.
 */
export const CHART_SERIES = [
  'light-dark(#4f46e5, #7c75f0)',
  'light-dark(#f47230, #e76624)',
  'light-dark(#00b894, #00a888)',
  'light-dark(#f2a600, #d28e05)',
  'light-dark(#ee7fac, #e24d8b)',
  'light-dark(#008a17, #0aac23)',
] as const;

const seriesVariables = CHART_SERIES.map((color, at) => `--s${at + 1}: ${color};`).join(' ');

/**
 * The stylesheet of the assistant's reports: the panel's preview, the downloaded file and the
 * published page all wrap the report in it. A report's markup comes from the web app's report
 * renderer; the first block of rules also dresses the plain HTML of reports written before it
 * (`kpis`, `bars`, `mark`). Set `color-scheme` before it.
 */
export const REPORT_STYLE = `
:root {
  --bg: light-dark(oklch(1 0 0), oklch(0.2044 0 0));
  --fg: light-dark(oklch(0.21 0.006 285.87), oklch(0.976 0.001 286.38));
  --muted: light-dark(oklch(0.48 0.006 286), oklch(0.72 0.004 286));
  --border: light-dark(oklch(0.92 0.004 286.32), oklch(0.3 0.008 285.76));
  --grid: light-dark(oklch(0.945 0.003 286.32), oklch(0.265 0.006 285.76));
  --accent: light-dark(oklch(0.969 0.001 286.38), oklch(0.245 0.004 286.12));
  --primary: light-dark(#4f46e5, #7c75f0);
  --link: light-dark(oklch(0.514 0.228 276.98), oklch(0.7 0.15 276.98));
  --up: light-dark(oklch(0.47 0.14 149.49), oklch(0.75 0.17 149.49));
  --down: light-dark(oklch(0.5 0.19 25.33), oklch(0.72 0.17 25.33));
  --warn: light-dark(oklch(0.52 0.12 70), oklch(0.8 0.14 80));
  --info: light-dark(oklch(0.5 0.14 250), oklch(0.74 0.12 250));
  ${seriesVariables}
  --series: var(--s1);
  --tone: var(--muted);
}
* { box-sizing: border-box; }
html { font: 14px/1.55 Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--fg); background: var(--bg); -webkit-text-size-adjust: 100%; }
body { margin: 0 auto; max-width: 960px; padding: 40px 28px 56px; overflow-wrap: break-word; }
h1 { font-size: 26px; line-height: 1.2; letter-spacing: -0.02em; font-weight: 650; margin: 0 0 6px; text-wrap: balance; }
h2 { font-size: 17px; line-height: 1.3; letter-spacing: -0.01em; font-weight: 600; margin: 28px 0 10px; }
h3 { font-size: 14px; font-weight: 600; margin: 18px 0 6px; }
p { margin: 0 0 10px; } a { color: var(--link); text-underline-offset: 2px; }
hr { border: 0; border-top: 1px solid var(--border); margin: 8px 0; width: 100%; }
.scope, small, figcaption, caption { color: var(--muted); font-size: 12.5px; }
.scope { margin-bottom: 20px; }
.up { color: var(--up); } .down { color: var(--down); }
.kpis { list-style: none; padding: 0; margin: 0 0 24px; display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
.kpi { border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
.kpi span { color: var(--muted); font-size: 12.5px; }
.kpi strong { font-size: 24px; line-height: 1.15; letter-spacing: -0.02em; font-weight: 650; overflow-wrap: anywhere; }
.kpi small { font-weight: 550; }
.bars { list-style: none; padding: 0; margin: 0 0 16px; display: grid; grid-template-columns: minmax(80px, max-content) 1fr max-content; gap: 8px 12px; align-items: center; }
.bars li { display: contents; } .bars li > span:last-child { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.bars .bar, .legend .bar { display: block; height: 14px; min-width: 2px; border-radius: 0 4px 4px 0; background: var(--primary); }
.bar.baseline { background: var(--muted); } .bar.up { background: var(--up); } .bar.down { background: var(--down); }
.legend { list-style: none; padding: 0; margin: 0 0 12px; display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 12.5px; color: var(--muted); }
.legend li { display: flex; align-items: center; gap: 6px; } .legend .bar { width: 16px; }
figure { margin: 0 0 20px; } figure svg { display: block; width: 100%; height: auto; }
svg text { fill: var(--muted); font-size: 11px; }
.mark { fill: var(--primary); } .mark.baseline { fill: var(--muted); } .mark.up { fill: var(--up); } .mark.down { fill: var(--down); }
.line { fill: none; stroke: var(--series); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.axis { stroke: var(--border); } .gridline { stroke: var(--grid); }
table { width: 100%; border-collapse: collapse; margin: 0 0 20px; font-size: 13px; }
caption { text-align: left; padding-bottom: 6px; }
th, td { padding: 8px 12px; border-bottom: 1px solid var(--border); text-align: left; vertical-align: top; }
th { font-weight: 550; color: var(--muted); font-size: 12px; } td { font-variant-numeric: tabular-nums; }
tr.highlight > * { background: var(--accent); font-weight: 600; color: var(--fg); }
ul, ol { padding-left: 20px; margin: 0 0 10px; } li { margin: 3px 0; }
pre, code { font-family: ui-monospace, monospace; font-size: 12px; }
blockquote { margin: 0 0 10px; padding-left: 12px; border-left: 3px solid var(--border); color: var(--muted); }

.col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.row { display: flex; flex-wrap: wrap; gap: 12px; min-width: 0; }
.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; min-width: 0; }
.stats.n4 { grid-template-columns: repeat(4, minmax(0, 1fr)); } .stats.n6 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.stats.n5 { grid-template-columns: repeat(6, minmax(0, 1fr)); } .stats.n5 > * { grid-column: span 2; } .stats.n5 > :nth-child(n + 4) { grid-column: span 3; }
.col > *, .row > * { margin: 0; min-width: 0; }
.row > * { flex: 1 1 300px; } .row > .kpi { flex: 1 1 150px; } .row > .badge { flex: 0 0 auto; align-self: center; }
h1 + .col { margin-top: 4px; }
.text > :first-child { margin-top: 0; } .text > :last-child { margin-bottom: 0; }
.col > .text:has(> h2:first-child) { margin-top: 20px; } .col > .text:first-child { margin-top: 0; }
.caption, .caption p { color: var(--muted); font-size: 12.5px; }
.card, .chart, .table-block, .flow { border: 1px solid var(--border); border-radius: 12px; padding: 16px 18px; }
.card .chart, .card .table-block, .card .flow { border: 0; border-radius: 0; padding: 0; }
.tab > h3 { margin-top: 0; }
.block-title { display: block; color: var(--fg); font-size: 13.5px; font-weight: 600; margin-bottom: 12px; }
.change { border-radius: 10px; padding: 1px 8px; background: color-mix(in oklab, currentColor 11%, transparent); }
.badge { display: inline-block; border-radius: 999px; padding: 1px 9px; font-size: 12px; font-weight: 550; white-space: nowrap; color: var(--tone); background: color-mix(in oklab, var(--tone) 12%, transparent); }
.good { --tone: var(--up); } .bad { --tone: var(--down); } .warning { --tone: var(--warn); } .info { --tone: var(--info); }
.callout { display: flex; flex-direction: column; gap: 2px; border-radius: 10px; padding: 10px 14px; border: 1px solid color-mix(in oklab, var(--tone) 28%, var(--border)); background: color-mix(in oklab, var(--tone) 7%, var(--bg)); }
.callout span { color: var(--muted); font-size: 13px; }

.scroll { overflow-x: auto; }
.scroll table { margin: 0; }
.table-block thead th, .chart-data thead th { white-space: nowrap; }
.table-block tbody tr:last-child > *, .chart-data tbody tr:last-child > * { border-bottom: 0; }
.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
tbody th { color: var(--fg); font-size: 13px; font-weight: 400; }

.chart { container-type: inline-size; }
.s1 { --series: var(--s1); } .s2 { --series: var(--s2); } .s3 { --series: var(--s3); }
.s4 { --series: var(--s4); } .s5 { --series: var(--s5); } .s6 { --series: var(--s6); }
.key { display: inline-block; flex: none; width: 10px; height: 10px; border-radius: 3px; background: var(--series); }
.plot { display: grid; grid-template-columns: auto minmax(0, 1fr); grid-template-rows: 220px auto; column-gap: 8px; padding-top: 20px; }
.plot-y { position: relative; font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }
.plot-y span { position: absolute; right: 0; transform: translateY(50%); line-height: 1; white-space: nowrap; }
.plot-box { position: relative; min-width: 0; }
.plot-x { grid-column: 2; display: flex; padding-top: 8px; font-size: 11px; line-height: 1.3; color: var(--muted); }
.plot-x span { flex: 1 1 0; min-width: 0; padding: 0 2px; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.grid { position: absolute; left: 0; right: 0; height: 0; border-top: 1px solid var(--grid); }
.grid.zero { border-top-color: var(--border); }
.bands { position: absolute; inset: 0; display: flex; }
.band { flex: 1 1 0; min-width: 0; display: flex; justify-content: center; gap: 2px; padding: 0 3px; }
.slot { position: relative; flex: 1 1 0; max-width: 28px; }
.slot > .bar { position: absolute; left: 0; right: 0; min-height: 1px; border-radius: 4px 4px 0 0; background: var(--series); }
.slot > .bar.neg { border-radius: 0 0 4px 4px; }
.val { position: absolute; left: 50%; bottom: 100%; transform: translateX(-50%); padding-bottom: 4px; font-size: 11px; font-weight: 550; line-height: 1; color: var(--fg); white-space: nowrap; font-style: normal; }
.bar.neg > .val { bottom: auto; top: 100%; padding: 4px 0 0; }
.chart .lines { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.area { fill: var(--series); opacity: 0.12; }
.dot { position: absolute; width: 8px; height: 8px; margin: 0 0 -4px -4px; border-radius: 50%; background: var(--series); box-shadow: 0 0 0 2px var(--bg); }
.dot::before { content: ""; position: absolute; inset: -9px; }
.dot > .val { padding-bottom: 7px; }
.tip { position: absolute; z-index: 2; left: 50%; bottom: calc(100% + 8px); transform: translateX(-50%); padding: 5px 9px; border-radius: 7px; background: var(--fg); color: var(--bg); font-size: 11.5px; font-weight: 500; font-style: normal; line-height: 1.3; white-space: nowrap; pointer-events: none; opacity: 0; transition: opacity 0.12s; }
.tip-start .tip { left: 0; transform: none; } .tip-end .tip { left: auto; right: 0; transform: none; }
.slot:hover .tip, .dot:hover .tip, .hlane:hover .tip { opacity: 1; }
.slot:hover > .bar, .hlane:hover .bar { filter: brightness(0.92); }
.hbars { display: grid; grid-template-columns: fit-content(36%) minmax(0, 1fr); gap: 10px 12px; align-items: center; }
.hlabel { font-size: 13px; line-height: 1.3; }
.hlanes { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.hlane { display: grid; grid-template-columns: minmax(0, 1fr) var(--val, 9ch); gap: 10px; align-items: center; font-size: 12.5px; }
.htrack { position: relative; height: 18px; }
.htrack > .bar { position: absolute; top: 0; bottom: 0; min-width: 2px; border-radius: 0 4px 4px 0; background: var(--series); }
.htrack > .bar.neg { border-radius: 4px 0 0 4px; }
.hval { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ring { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 16px 28px; }
.chart .ring svg { flex: none; width: 164px; height: 164px; }
.part { stroke: var(--series); }
.ring-total { fill: var(--fg); font-size: 5px; font-weight: 650; letter-spacing: -0.02em; }
.ring-total.long { font-size: 3.8px; }
.ring-parts { flex: 1 1 200px; list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; gap: 9px 10px; align-items: center; font-size: 13px; }
.ring-parts li { display: contents; }
.ring-parts b { font-weight: 550; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ring-parts small { text-align: right; font-variant-numeric: tabular-nums; min-width: 4ch; }
.chart-data { margin-top: 14px; font-size: 12px; }
.chart-data summary { width: max-content; cursor: pointer; color: var(--muted); }
.chart-data .scroll { margin-top: 8px; }
.chart-data table { font-size: 12px; } .chart-data th, .chart-data td { padding: 5px 10px; }
.steps { list-style: none; margin: 0; padding: 0; }
.step { position: relative; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; margin: 0; padding: 0 0 14px 22px; }
.step:last-child { padding-bottom: 0; }
.step::before { content: ""; position: absolute; left: 0; top: 6px; width: 9px; height: 9px; border-radius: 50%; border: 2px solid var(--primary); background: var(--bg); }
.step::after { content: ""; position: absolute; left: 4px; top: 19px; bottom: -3px; width: 1px; background: var(--border); }
.step:last-child::after { display: none; }
.step i { font-style: normal; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted); }
.branches { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; margin-top: 14px; }
.branch { border: 1px dashed var(--border); border-radius: 10px; padding: 12px 14px; }
.branch > b { display: inline-block; margin-bottom: 10px; border-radius: 6px; padding: 0 7px; background: var(--accent); color: var(--muted); font-size: 12px; font-weight: 550; }

@container (max-width: 440px) {
  .dense .val { display: none; }
  .dense .plot-x span:nth-child(even) { visibility: hidden; }
}
@media (max-width: 760px) {
  .stats.n4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 560px) {
  .stats.n5, .stats.n6 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .stats.n5 > :nth-child(n) { grid-column: auto; } .stats.n5 > :nth-child(5) { grid-column: span 2; }
}
@media (max-width: 640px) {
  body { padding: 20px 16px 32px; }
  h1 { font-size: 22px; } h2 { font-size: 16px; }
  .kpi strong { font-size: 21px; }
  .card, .chart, .table-block, .flow { padding: 14px; }
  .table-block thead th { white-space: normal; }
  .plot { grid-template-rows: 190px auto; }
}
@media print {
  :root { color-scheme: light; }
  @page { margin: 14mm; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { padding: 0; max-width: none; }
  .kpi, .chart, .table-block, .flow, .callout, .card, tr { break-inside: avoid; }
  h2, h3, .block-title { break-after: avoid; }
  .tip, .chart-data { display: none; }
  .scroll { overflow: visible; }
}`;

/** What a report may load, wherever it is shown: its own styles and pictures written into it. */
export const REPORT_POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";
