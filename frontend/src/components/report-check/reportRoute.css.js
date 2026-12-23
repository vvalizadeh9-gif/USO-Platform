/** Styles of <uep-report-route>, inside its shadow root: the rings on the left,
 * and on the right the same rings laid flat, a line for each technology. The
 * board measures the room it has, so that a site fits without scrolling. */
export default `
:host { --ink: #1d1d1f; --good: #0a7a55; --good-ink: #075c40; --bad: #b91c26; --bad-ink: #a3141f; --sub: #5f5f66; --line: #ececf0; --track: #ebebef; --upload: #ffcb05; --part: #0b8a61; --part-end: #1fc48c; --part-bad: #dc3743; --paper: #fff; --side: 364px;
  position: relative; display: flex; flex-direction: column; flex: 1; min-height: 0; padding: 0 20px 12px !important; color: var(--ink); font-size: 14px; line-height: 20px; font-variant-numeric: tabular-nums; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
p, h3, h4, ul, dl, dd { margin: 0; padding: 0; list-style: none; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

/* The answer first, in one line. */
.band { flex: none; display: flex; align-items: center; gap: 14px; min-height: 56px; padding-bottom: 8px; margin-inline-end: calc(var(--side) + 20px); }
.band > div { flex: 1; min-width: 0; }
.band h3 { font-size: 20px; line-height: 26px; font-weight: 600; }
.band p { overflow: hidden; color: var(--sub); text-overflow: ellipsis; } .band.is-bad p { color: var(--bad); }

button { min-height: 36px; padding: 0 14px; border: 1px solid #b9b9bd; border-radius: 10px; background: #fff; color: var(--ink); font: inherit; font-weight: 600; cursor: pointer; }
button:hover { background: #f6f6f4; } button:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
.add { border-color: var(--ink); background: var(--ink); color: #fff; } .add:hover { background: #38383b; }

/* The villages, when there are several. The small ring of each is its progress. */
.route { flex: none; display: flex; gap: 2px; margin-inline-end: calc(var(--side) + 20px); padding: 4px; border-radius: 14px; background: #f3f3f5; }
.town { flex: 1 1 0; min-width: 30px; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 2px 6px; border: 0; background: none; font-weight: 500; }
.town:hover { background: rgb(255 255 255 / 0.6); } .town[aria-pressed=true] { background: #fff; box-shadow: 0 1px 3px rgb(0 0 0 / 0.16); font-weight: 600; }
.name { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ring { flex: none; width: 16px; height: 16px; border-radius: 50%; background: conic-gradient(var(--arc, #f2b900) calc(var(--at, 0) * 360deg), #d0d0d6 0); mask: radial-gradient(circle, transparent 4.5px, #000 5px); }
.town.is-good { --arc: #0f9d6c; } .town.is-bad { --arc: #d93440; }
:host([many]) .town { flex-direction: column; gap: 3px; padding: 5px 2px; font-size: 13px; line-height: 17px; }

.scene { position: absolute; top: var(--top, 70px); right: calc(var(--side) + 40px); bottom: 14px; left: 20px; display: grid; place-items: center; }
.scene canvas { display: block; }
.centre { position: absolute; display: grid; justify-items: center; text-align: center; }
.centre b { font-size: 2em; line-height: 1.1; font-weight: 600; letter-spacing: -0.035em; } .centre span { color: var(--sub); font-size: 13px; line-height: 18px; }
.centre[data-tone=bad] b { color: var(--bad); } .centre.is-small span { display: none; } .centre.is-small b { font-size: 1.9em; }

/* An item has the same column in every technology. */
.board { position: absolute; top: 0; right: 12px; bottom: 12px; width: var(--side); container: board / size; }
.cards { height: 100%; display: flex; flex-direction: column; padding: 0 4px 0 8px; }
.card { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; } .card + .card { border-top: 1px solid var(--line); }
.card h4 { display: flex; align-items: center; gap: 6px; margin-bottom: 7px; font: 600 18px/24px Poppins, Inter, sans-serif; }
.card h4 .n { margin-inline-start: auto; font: 500 14px/20px Inter, system-ui, sans-serif; } .card h4 svg { width: 18px; height: 18px; }
.card h4.is-pass { color: var(--good-ink); } .card h4.is-fail { color: var(--bad-ink); } .card h4:not(.is-pass, .is-fail) svg { visibility: hidden; }
.card ul { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); column-gap: 7px; }
.item { position: relative; display: flex; flex-direction: column; min-width: 0; }
.part { flex: none; height: 9px; margin-bottom: 7px; overflow: hidden; border-radius: 5px; background: var(--track); }
.part i { display: block; height: 100%; border-radius: 5px; background: linear-gradient(90deg, var(--part), var(--part-end)) calc(var(--n) * 25%) 0 / 500% 100%; transform: translateX(-101%); transition: transform 320ms cubic-bezier(0, 0, 0.3, 1); }
:is(.is-pass, .is-fail) > .part i { transform: none; } .is-fail > .part i { background: var(--part-bad); }
.value, .limit { font-size: 16px; line-height: 22px; font-weight: 600; letter-spacing: -0.01em; white-space: nowrap; } .limit { color: var(--sub); font-size: 14px; font-weight: 400; }
.item:not(.is-pass, .is-fail) .value, :is(.is-pass, .is-fail) > .limit { display: none; }
.label { color: var(--sub); font-size: 13px; line-height: 16px; white-space: pre-line; } .is-fail > .value { color: var(--bad); } .is-fail > .label { color: var(--bad-ink); } .item:hover .label { color: var(--ink); }
.dot circle { fill: #fff; stroke: #c4c4c8; stroke-width: 1.5; } .dot path { fill: none; stroke: #fff; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; opacity: 0; }
.is-pass > .dot circle { fill: var(--good); stroke: var(--good); } .is-fail > .dot circle { fill: var(--bad); stroke: var(--bad); } .is-pass > .dot .yes, .is-fail > .dot .no { opacity: 1; }
/* A cross on a part that failed, so that its colour is not the only sign. */
.item .dot { display: none; } .item.is-fail .dot { position: absolute; top: -4px; left: 50%; display: block; width: 17px; height: 17px; margin-left: -8.5px; border-radius: 50%; box-shadow: 0 0 0 2px #fff; }
.item.is-fresh .dot { animation: pop 220ms ease-out; } @keyframes pop { from { transform: scale(0.4); } 60% { transform: scale(1.2); } }

.facts { flex: none; padding-top: 8px; border-top: 1px solid var(--line); }
.facts p { overflow: hidden; color: var(--sub); font-size: 13px; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; }
.facts div { display: flex; flex-wrap: wrap; gap: 0 14px; } .facts button { min-height: 26px; padding: 0; border: 0; background: none; font-size: 13px; text-decoration: underline; text-underline-offset: 3px; }

.about { position: absolute; inset: 0 12px 12px; z-index: 3; overflow: auto; padding: 14px 18px; border: 1px solid var(--line); border-radius: 14px; background: #fff; box-shadow: 0 8px 28px rgb(0 0 0 / 0.14); }
.about header { display: flex; align-items: center; justify-content: space-between; font-size: 16px; font-weight: 600; }
.about dl { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 6px 16px; margin-top: 8px; } .about dt { color: var(--sub); } .about dd { overflow-wrap: anywhere; }

:host([single]) .route { display: none; }
:host([compact]) { flex: none; } :host([compact]) :is(.route, .scene, .board) { display: none; } :host([compact]) .band { margin-inline-end: 0; }

@container board (max-height: 412px) { .facts { padding-top: 4px; } .facts p { display: none; } }
/* On a low screen the technology stands beside its items, not above them. */
@container board (max-height: 344px) {
  .cards { padding: 2px 4px 4px; } .card { display: grid; grid-template-columns: 36px minmax(0, 1fr); align-content: center; } .card h4 { align-self: start; margin: 0; font-size: 16px; line-height: 20px; } .card h4 :is(.n, svg) { display: none; }
  .part { height: 6px; margin-bottom: 2px; } .value { font-size: 14px; line-height: 18px; } .limit { font-size: 13px; line-height: 18px; } .label { font-size: 12px; line-height: 14px; } .item.is-fail .dot { width: 14px; height: 14px; margin-left: -7px; }
  .facts { padding-top: 0; } .facts button { min-height: 22px; line-height: 20px; }
}
@media (max-height: 740px) {
  :host { --side: 350px; padding: 0 16px 6px !important; }
  .band { min-height: 42px; padding-bottom: 4px; } .band h3 { font-size: 16px; line-height: 20px; }
  .scene { bottom: 8px; left: 16px; } .board { bottom: 8px; } .route { padding: 2px; } .town { min-height: 30px; gap: 4px; padding: 2px; font-size: 13px; } .every { flex-grow: 0.5; }
}
@media (max-width: 1340px) and (min-width: 761px) { .band { gap: 8px; } .band button { padding: 0 9px; font-size: 13px; } }
@media (max-height: 740px) and (min-width: 761px) {
  .band p { white-space: nowrap; }
  :host([many]) .route { display: grid; grid-template-columns: repeat(auto-fit, minmax(44px, 1fr)); gap: 0; } :host([many]) .town { flex-direction: row; min-width: 0; min-height: 24px; gap: 3px; padding: 0 2px; font-size: 12px; }
  :host([many]) .ring { width: 10px; height: 10px; mask: none; }
}
@media (max-width: 760px) {
  :host { flex: none; padding: 0 12px 12px !important; } .band { flex-wrap: wrap; } .band > div { flex-basis: 60%; } .band, .route { margin-inline-end: 0; }
  .route { margin-top: 4px; overflow-x: auto; } .town { min-width: 84px; min-height: 44px; }
  .scene { position: relative; inset: auto; order: 1; height: 320px; margin-top: 12px; }
  .board { position: static; order: 2; width: auto; margin-top: 12px; container-type: normal; } .cards { height: auto; padding: 0; } .card { flex: none; padding: 14px 0; } .label { letter-spacing: -0.02em; } .facts button { min-height: 44px; }
  .about { inset-inline: 12px; } .about dl { grid-template-columns: minmax(0, 1fr); gap: 0; } .about dd { margin-bottom: 8px; }
}
.is-still, .is-still * { animation: none !important; transition: none !important; }
`
