/** Styles of <uep-report-route>, inside its shadow root. */
export default `
:host { --ink: #1d1d1f; --good: #0a7a55; --bad: #b91c26; --sub: #5f5f66; --line: #e6e6e3; --soft: #f6f6f4; --mark: #ffcb05;
  display: flex; flex-direction: column; flex: 1; min-height: 0; color: var(--ink); font-size: 14px; line-height: 20px; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
p, h3, ul { margin: 0; padding: 0; list-style: none; }

.band { flex: none; display: flex; align-items: center; gap: 12px; min-height: 60px; margin: 0 20px; padding: 8px 0 12px; }
.band h3 { font-size: 20px; line-height: 28px; font-weight: 600; font-variant-numeric: tabular-nums; }
.band p { color: var(--sub); white-space: pre-line; font-variant-numeric: tabular-nums; }
.band > div { flex: 1; min-width: 0; }
.seal { flex: none; width: 36px; height: 36px; } .seal circle { fill: var(--good); } .seal path { fill: none; stroke: #fff; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1; animation: draw 300ms ease-out; }
.seal.is-bad circle { fill: var(--bad); } .seal .no, .seal.is-bad .yes { display: none; } .seal.is-bad .no { display: inline; }
@keyframes draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
.failures { flex: none; margin: 0 20px 12px; padding: 10px 14px; border-radius: 10px; background: #fdeeee; color: var(--bad); font-weight: 500; }
.failures bdi { font-weight: 600; }

button { min-height: 36px; padding: 0 14px; border: 1px solid #b9b9bd; border-radius: 10px; background: #fff; color: var(--ink); font: inherit; font-weight: 600; cursor: pointer; }
button:hover { background: var(--soft); } button:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
.add { border-color: var(--ink); background: var(--ink); color: #fff; } .add:hover { background: #38383b; }

.table { flex: 1; min-height: 0; padding: 0 20px 12px; overflow: auto; scrollbar-width: thin; }
.table:focus-visible { outline: 2px solid var(--ink); outline-offset: -2px; }
table { width: 100%; min-width: calc(248px + var(--count) * 82px); border-collapse: separate; border-spacing: 0; table-layout: fixed; font-variant-numeric: tabular-nums; }
th, td { padding: 0; font-weight: 400; text-align: start; }
.c-tech { width: 40px; } .c-item { width: 208px; } .c-town { width: clamp(82px, calc((100% - 248px - var(--tail)) / var(--count)), 168px); }
thead th { position: sticky; top: 0; z-index: 2; background: #fff; vertical-align: top; border-bottom: 1px solid var(--line); }
thead th.town { text-align: center; }
.name { display: block; padding: 0 6px; overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.under { display: block; min-height: 18px; overflow: hidden; color: var(--sub); font-size: 13px; line-height: 18px; text-align: center; text-overflow: ellipsis; white-space: nowrap; }
.do { display: block; height: 28px; } .do button { min-height: 26px; padding: 0 8px; border-color: transparent; background: none; font-size: 13px; text-decoration: underline; text-underline-offset: 3px; } .do button:hover { background: var(--soft); }
.heads { display: flex; align-items: flex-end; justify-content: space-between; height: 94px; padding: 0 8px 4px 0; color: var(--sub); font-size: 13px; }

/* The route: one stop for each village, and the marker on its way. */
.rail { position: relative; display: block; height: 30px; }
.rail::before { content: ''; position: absolute; inset: 14px 0 auto; height: 3px; background: #dededb; }
.rail i { position: absolute; left: 0; top: 14px; width: 100%; height: 3px; background: var(--ink); transform: scaleX(var(--at, 0)); transform-origin: left; }
.stop { position: absolute; left: 50%; top: 50%; width: 22px; height: 22px; margin: -11px; overflow: visible; }
.stop .o { fill: #fff; stroke: #a9a9ad; stroke-width: 2; } .stop path { fill: none; stroke: #fff; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; opacity: 0; }
.is-good .stop .o { fill: var(--good); stroke: var(--good); } .is-bad .stop .o { fill: var(--bad); stroke: var(--bad); }
.is-good .yes, .is-bad .no { opacity: 1; }
.is-busy .stop .o, .is-end .stop .o { stroke: var(--ink); } .is-end .stop .o { fill: var(--mark); }
.van { position: absolute; left: calc(var(--at, 0) * 100%); top: 50%; width: 30px; height: 16px; margin: -8px -15px; }
.tail .rail::before, .tail .rail i { right: 50%; width: 50%; }

tbody tr > * { height: 28px; border-bottom: 1px solid var(--line); }
.blank { border: 0; }
tr.is-last > .blank { border: 0; } .tech { padding-top: 4px; font-weight: 600; vertical-align: top; }
.item { padding-inline-end: 8px; white-space: nowrap; } .item span { display: flex; justify-content: space-between; gap: 4px; } .item small { color: var(--sub); font-size: 13px; }
tr.is-last > * { border-bottom-color: #a9a9ad; }
.cell { text-align: center; font-size: 13px; white-space: nowrap; }
.cell > span:first-child { display: flex; align-items: center; justify-content: center; gap: 5px; opacity: 0; }
.cell.is-pass > span, .cell.is-fail > span { opacity: 1; }
.cell svg { flex: none; width: 16px; height: 16px; } .cell circle { fill: var(--good); } .cell path { fill: none; stroke: #fff; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
.cell .no, .is-fail .yes { display: none; } .is-fail .no { display: inline; } .is-fail circle { fill: var(--bad); }
.is-fail { background: #fdeeee; color: var(--bad); font-weight: 700; }
.is-fresh > span:first-child { animation: in 180ms ease-out; }
@keyframes in { from { opacity: 0; transform: translateY(5px); } }

.zone { padding: 6px; vertical-align: top; }
.zone > * { position: relative; display: grid; place-content: center; justify-items: center; gap: 4px; width: 100%; height: 100%; min-height: 322px; overflow: hidden; padding: 8px; border-radius: 10px; background: var(--soft); color: var(--sub); font-size: 13px; line-height: 18px; text-align: center; white-space: normal; }
.zone button { border: 1.5px dashed #a9a9ad; font-weight: 400; } .zone button b { color: var(--ink); font-size: 14px; font-weight: 600; } .zone button:hover, .zone.is-over button { border-color: var(--ink); background: #fff9e0; }
.fill::before { content: ''; position: absolute; inset: 0; background: #ffe48a; transform: translateY(calc((1 - var(--up, 0)) * 100%)); }
.fill > * { position: relative; } .fill b { color: var(--ink); font-size: 28px; line-height: 34px; font-weight: 600; } .fill { color: var(--ink); }
.zone .wrong { background: #fdeeee; color: var(--bad); font-weight: 500; }

tfoot th, tfoot td { padding: 6px 6px 0; overflow: hidden; color: var(--sub); font-size: 13px; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; }
tfoot th { padding-inline-start: 0; } tfoot td { color: var(--ink); text-align: center; } tfoot tr:first-child > * { padding-top: 10px; }
.notes { margin-top: 12px; color: var(--sub); font-size: 13px; line-height: 18px; } .notes li + li { margin-top: 4px; } .notes .is-warning { color: #7a4b00; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
:host([compact]) { flex: none; } :host([compact]) .table { display: none; }

@media (max-height: 820px) { tbody tr > * { height: 26px; } .zone > * { min-height: 298px; } .band { min-height: 52px; padding-block: 4px 8px; } }
@media (max-height: 640px) { :host { overflow: auto; } .table { flex: none; } }
@media (max-width: 760px) {
  .band, .failures { margin-inline: 12px; } .band { flex-wrap: wrap; } .band > div { flex-basis: 60%; } .table { padding-inline: 12px; }
  .c-tech { width: 32px; } .c-item { width: 140px; } .item { white-space: normal; } .item span { display: block; font-size: 13px; line-height: 16px; padding-block: 4px; } .item small { display: block; }
  .c-town { width: 92px; } table { min-width: calc(172px + var(--count) * 92px); }
}
.is-still * { animation: none !important; }
`
