/** Styles of <uep-report-route>, inside its shadow root. The board measures the
 * room it has and gets denser, so that a site fits without scrolling. */
export default `
:host { --ink: #1d1d1f; --good: #0a7a55; --bad: #b91c26; --sub: #5f5f66; --line: #e6e6e3; --soft: #f6f6f4; --mark: #ffcb05;
  position: relative; display: flex; flex-direction: column; flex: 1; min-height: 0; padding: 0 20px 12px !important; color: var(--ink); font-size: 14px; line-height: 20px; font-variant-numeric: tabular-nums; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
p, h3, h4, ul, dl, dd { margin: 0; padding: 0; list-style: none; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

.band { flex: none; display: flex; align-items: center; gap: 14px; min-height: 60px; padding: 4px 0 8px; }
.band > div { flex: 1; min-width: 0; }
.band h3 { font-size: 20px; line-height: 26px; font-weight: 600; }
.band p { overflow: hidden; color: var(--sub); text-overflow: ellipsis; white-space: nowrap; }
.band.is-bad p { color: var(--bad); }

.seal { position: relative; flex: none; display: grid; place-items: center; width: 48px; height: 48px; font-size: 14px; font-weight: 600; }
.seal svg { position: absolute; inset: 0; } .seal circle { fill: none; stroke: #e2e2de; stroke-width: 4; }
.seal .ring { stroke: var(--mark); stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: calc(1 - var(--up, 0)); transform: rotate(-90deg); transform-origin: center; opacity: var(--on, 0); }
.seal path { fill: none; stroke: #fff; stroke-width: 3.5; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1; opacity: 0; }
.is-good .seal circle { fill: var(--good); stroke: var(--good); } .is-bad .seal circle { fill: var(--bad); stroke: var(--bad); }
.is-good .seal .yes, .is-bad .seal .no { opacity: 1; animation: draw 300ms ease-out; }
@keyframes draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }

button { min-height: 36px; padding: 0 14px; border: 1px solid #b9b9bd; border-radius: 10px; background: #fff; color: var(--ink); font: inherit; font-weight: 600; cursor: pointer; }
button:hover { background: var(--soft); } button:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
.add { border-color: var(--ink); background: var(--ink); color: #fff; } .add:hover { background: #38383b; }

/* The route: one stop for each village, and the marker on its way. A stop opens its village. */
.route { flex: none; display: flex; margin-bottom: 12px; }
.route > * { flex: 1 1 0; min-width: 30px; }
.town, .tail { position: relative; min-height: 0; padding: 6px 2px 4px; border: 0; border-radius: 10px; background: none; font-weight: 400; text-align: center; }
.town[aria-pressed=true] { background: #fff4c4; font-weight: 600; }
.name, .under { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.under { min-height: 18px; color: var(--sub); font-size: 13px; line-height: 18px; font-weight: 400; } .is-bad .under { color: var(--bad); font-weight: 600; }
.rail { position: relative; display: block; height: 26px; }
.rail::before { content: ''; position: absolute; inset: 12px -2px auto; height: 3px; background: #d5d5d1; }
.rail i { position: absolute; left: -2px; right: -2px; top: 12px; height: 3px; background: var(--ink); transform: scaleX(var(--at, 0)); transform-origin: left; }
.every .rail::before, .every .rail i { left: 50%; } .tail .rail::before, .tail .rail i { right: 50%; }
.stop { position: absolute; left: 50%; top: 50%; width: 22px; height: 22px; margin: -11px; overflow: visible; }
.stop .o { fill: #fff; stroke: #a9a9ad; stroke-width: 2; } .stop path { fill: none; stroke: #fff; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; opacity: 0; }
.is-good .stop .o { fill: var(--good); stroke: var(--good); } .is-bad .stop .o { fill: var(--bad); stroke: var(--bad); }
.is-good .stop .yes, .is-bad .stop .no { opacity: 1; }
.is-busy .stop .o, .is-end .stop .o { stroke: var(--ink); } .is-end .stop .o { fill: var(--mark); }
.van { position: absolute; left: calc(var(--at, 0) * 100%); top: 50%; width: 30px; height: 16px; margin: -8px -15px; }

/* The items: one card for each technology, one line and one bar for each item. */
.board { --row: 44px; flex: 1; min-height: 0; container: board / size; }
.cards { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 12px; align-items: stretch; }
.first { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.card { min-width: 0; padding: 8px 14px 6px; border: 1px solid var(--line); border-radius: 14px; }
.card h4 { display: flex; justify-content: space-between; font-size: 16px; line-height: 26px; font-weight: 600; } .card h4 svg { width: 20px; height: 20px; align-self: center; }
.item { position: relative; display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; align-content: center; column-gap: 6px; height: var(--row); }
.item > svg { align-self: center; } .item svg, .card h4 svg { width: 16px; height: 16px; }
.dot circle { fill: #fff; stroke: #c4c4c8; stroke-width: 1.5; } .dot path { fill: none; stroke: #fff; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; opacity: 0; }
.is-pass > .dot circle { fill: var(--good); stroke: var(--good); } .is-pass > .dot .yes { opacity: 1; }
.is-fail > .dot circle { fill: var(--bad); stroke: var(--bad); } .is-fail > .dot .no { opacity: 1; }
.is-fresh > .dot { animation: pop 220ms ease-out; } @keyframes pop { from { transform: scale(0.4); } 60% { transform: scale(1.2); } }
.label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .value { font-weight: 600; text-align: end; white-space: nowrap; } .is-fail .value, .is-fail .label { color: var(--bad); font-weight: 600; }
.gauge { grid-column: 2; position: relative; align-self: center; height: 6px; border-radius: 3px; background: #ececea; }
.gauge i { position: absolute; inset: 0; border-radius: 3px; background: var(--good); transform: scaleX(var(--to, 0)); transform-origin: left; transition: transform 320ms ease-out; } .is-fail .gauge i { background: var(--bad); }
.gauge::after { content: ''; position: absolute; left: 60%; top: -3px; width: 2px; height: 12px; background: var(--ink); }
.limit { color: var(--sub); font-size: 13px; line-height: 16px; text-align: end; white-space: nowrap; }

.facts { flex: 1; min-height: 0; overflow: hidden; border-color: transparent; background: var(--soft); }
.facts h4 { gap: 8px; } .facts h4 bdi, .facts p { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .facts p { color: var(--sub); font-size: 13px; line-height: 20px; }
.facts div { display: flex; flex-wrap: wrap; gap: 0 14px; } .facts button { min-height: 26px; padding: 0; border: 0; background: none; font-size: 13px; text-decoration: underline; text-underline-offset: 3px; }

.about { position: absolute; inset: 0 12px 12px; z-index: 3; overflow: auto; padding: 14px 18px; border: 1px solid var(--line); border-radius: 14px; background: #fff; box-shadow: 0 8px 28px rgb(0 0 0 / 0.14); }
.about header { display: flex; align-items: center; justify-content: space-between; font-size: 16px; font-weight: 600; }
.about dl { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 6px 16px; margin-top: 8px; } .about dt { color: var(--sub); } .about dd { overflow-wrap: anywhere; }

:host([compact]) { flex: none; } :host([compact]) :is(.route, .board) { display: none; }

@container board (min-height: 304px) { .cards { --row: 52px; } }
@container board (max-height: 263px) { .cards { --row: 36px; } .gauge { height: 4px; } .card { padding-block: 5px 3px; } .card h4 { line-height: 22px; } .cards, .first { gap: 10px; } }
@container board (max-height: 213px) {
  .cards { --row: 25px; } .cards, .first { gap: 8px; } .card { padding: 2px 12px; border-radius: 10px; } .card h4 { font-size: 14px; line-height: 20px; }
  .item { align-content: start; } .gauge { grid-column: 2 / 4; height: 3px; } .gauge::after { top: -2px; height: 7px; } .limit { display: none; } .item > svg { grid-row: 1; }
  .facts p { line-height: 17px; } .facts button { min-height: 20px; }
}
@container board (max-height: 151px) { .cards { --row: 20px; } .card { padding-inline: 8px; } .item { grid-template-columns: 16px minmax(0, 1fr) auto; column-gap: 4px; } .gauge { display: none; } .facts p { display: none; } }
@media (max-height: 740px) {
  .band { min-height: 42px; padding: 0 0 4px; } .seal { width: 40px; height: 40px; font-size: 13px; } .band h3 { font-size: 16px; line-height: 20px; }
  .route { margin-bottom: 6px; } .town, .tail { padding: 2px; } .rail { height: 24px; } .rail::before, .rail i { top: 11px; } .under { display: none; }
  :host { padding: 0 16px 6px !important; }
}
@media (max-width: 760px) {
  :host { flex: none; padding: 0 12px 12px !important; } .band { flex-wrap: wrap; } .band > div { flex-basis: 60%; } .band p { white-space: normal; } .under { display: block; }
  .route { overflow-x: auto; } .route > * { min-width: 68px; }
  .board { container-type: normal; } .cards { --row: 44px; grid-auto-flow: row; } .about { inset-inline: 12px; } .about dl { grid-template-columns: minmax(0, 1fr); gap: 0; } .about dd { margin-bottom: 8px; }
}
.is-still, .is-still * { animation: none !important; transition: none !important; }
`
