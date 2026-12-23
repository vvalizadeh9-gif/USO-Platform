/** Styles of <uep-check-stage>, inside its shadow root. */
export default `
:host { --ink: #1d1d1f; --yellow: #ffd84a; --good: #0a7a55; --lit: #3fe0a0; --bad: #c4232b; --hot: #ff6b61; --sub: #6a6a70; --line: #ececea; }
* { box-sizing: border-box; }
dialog { width: min(1000px, 94vw); height: min(680px, 94dvh); max-width: none; max-height: none; padding: 0; border: 0; border-radius: 28px; overflow: hidden; background: #fff; color: var(--ink);
  font-size: 14px; line-height: 20px; box-shadow: 0 40px 120px rgb(0 0 0 / .35); }
dialog[open] { display: grid; grid-template-columns: minmax(0, 11fr) minmax(0, 12fr); animation: rise 420ms cubic-bezier(.2, .9, .25, 1); }
dialog:focus { outline: none; }
dialog::backdrop { background: rgb(29 29 31 / .5); backdrop-filter: blur(10px); animation: fade 300ms; }
@keyframes rise { from { opacity: 0; transform: translateY(28px) scale(.96); } }
@keyframes fade { from { opacity: 0; } }

.map { position: relative; display: grid; grid-template-rows: auto minmax(0, 1fr); padding: 28px; overflow: hidden; background: var(--yellow); transition: background 700ms; }
.map.is-green { background: #a9ebc9; }
.map.is-red { background: #ffc9c2; }
h2 { margin: 0; font-family: var(--uep-font-title, inherit); font-size: 20px; line-height: 28px; font-weight: 600; text-align: left; }
.file { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.scene { position: relative; min-height: 0; }
.scene > svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.road { fill: none; stroke: var(--ink); stroke-width: 26; }
.lane { fill: none; stroke: rgb(255 255 255 / .28); stroke-width: 1.5; stroke-dasharray: 7 9; }
.trail { fill: none; stroke: var(--lit); stroke-width: 8; stroke-linecap: round; stroke-dasharray: 0 13; transition: opacity 500ms; }
.is-checking .trail, .is-end .trail { opacity: .22; }
.leg { fill: none; stroke-width: 9; stroke-linecap: round; opacity: 0; transition: opacity 260ms, stroke-width 420ms cubic-bezier(.3, 2.4, .5, 1); }
.leg.is-pass { stroke: var(--lit); opacity: 1; }
.leg.is-fail { stroke: var(--hot); opacity: 1; stroke-width: 15; }
.contour { fill: none; stroke: rgb(29 29 31 / .09); stroke-width: 1.5; }
.wave { fill: none; stroke: var(--ink); stroke-width: 2; opacity: 0; transform-box: fill-box; transform-origin: center; }
.is-checking .wave { animation: wave 1800ms infinite ease-out; }
.is-end.is-green .wave { animation: wave 2200ms 3 ease-out; }
.wave:nth-of-type(2) { animation-delay: 600ms !important; }
.wave:nth-of-type(3) { animation-delay: 1200ms !important; }
@keyframes wave { from { opacity: .55; transform: scale(.12); } to { opacity: 0; transform: scale(1); } }
.car { transition: opacity 300ms; filter: drop-shadow(0 3px 4px rgb(0 0 0 / .35)); }
.is-end .car { opacity: 0; }

.mid { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; text-align: center; pointer-events: none; }
.count { font-family: var(--uep-font-title, inherit); display: flex; align-items: baseline; font-size: clamp(48px, 8vw, 88px); line-height: 1; font-weight: 650; letter-spacing: -.045em; font-variant-numeric: tabular-nums; }
.count small { margin-inline-start: .22em; font-size: .38em; letter-spacing: -.01em; font-weight: 600; }
.words { min-height: 40px; max-width: 200px; margin: 8px 0 0; font-variant-numeric: tabular-nums; }
.seal { display: none; width: 104px; height: 104px; }
.seal circle { fill: var(--ink); transform-origin: center; }
.seal path { fill: none; stroke: #fff; stroke-width: 7; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1; stroke-dashoffset: 1; }
.is-end .seal { display: block; }
.is-end .seal circle { animation: pop 520ms cubic-bezier(.3, 1.7, .5, 1); }
.is-end .seal path { animation: draw 420ms 260ms forwards ease-out; }
.is-green .seal circle { fill: var(--good); }
.is-red .seal circle { fill: var(--bad); }
.is-green .seal .no, .is-red .seal .yes { display: none; }
.is-end .count { display: none; }
.is-end .words { font-size: 16px; line-height: 22px; font-weight: 600; }
@keyframes pop { from { transform: scale(0); } }
@keyframes draw { to { stroke-dashoffset: 0; } }

.side { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; min-height: 0; }
.side header { display: flex; align-items: start; justify-content: space-between; gap: 12px; padding: 28px 28px 12px; }
.side header p { margin: 0; color: var(--sub); }
button { font: inherit; font-weight: 600; min-height: 44px; padding: 0 20px; border: 1px solid #c9c9cc; border-radius: 14px; background: #fff; color: var(--ink); cursor: pointer; transition: transform 160ms, background 160ms; }
button:hover { background: #f4f4f2; }
button:active { transform: scale(.97); }
button:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
button.main { border-color: var(--ink); background: var(--ink); color: #fff; }
.list { margin: 0; padding: 0 16px; overflow-y: auto; list-style: none; scroll-behavior: smooth; }
.list li { position: relative; display: grid; grid-template-columns: 24px minmax(0, 1fr) auto; align-items: center; gap: 12px; min-height: 39px; padding: 0 12px; border-radius: 12px; color: var(--sub); transition: color 200ms, background 300ms; }
.list li + li::before { content: ''; position: absolute; inset: -.5px 12px auto; height: 1px; background: var(--line); }
.list li.is-next-tech { margin-top: 8px; }
.list li:is(.is-now, .is-pass, .is-fail) { color: var(--ink); }
.list li.is-now { background: #fff6d6; }
.list li.is-fail { background: #ffeceb; }
.value { text-align: end; font-weight: 600; font-variant-numeric: tabular-nums; opacity: 0; transition: opacity 200ms; }
.value small { margin-inline-start: 8px; color: var(--sub); font-size: 12px; font-weight: 400; }
:is(.is-now, .is-pass, .is-fail) > .value { opacity: 1; }
.is-fail .value { color: var(--bad); }
.mark { width: 24px; height: 24px; overflow: visible; }
.mark .ring { fill: none; stroke: #d5d5d3; stroke-width: 2; transition: fill 200ms, stroke 200ms; }
.mark .spin { fill: none; stroke: var(--ink); stroke-width: 2; stroke-linecap: round; stroke-dasharray: 14 60; opacity: 0; transform-origin: center; }
.is-now .spin { opacity: 1; animation: spin 700ms infinite linear; }
.mark .glyph { fill: none; stroke: #fff; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1; stroke-dashoffset: 1; }
.is-pass .ring { fill: var(--good); stroke: var(--good); }
.is-fail .ring { fill: var(--bad); stroke: var(--bad); }
:is(.is-pass .yes, .is-fail .no) { stroke-dashoffset: 0; transition: stroke-dashoffset 280ms 60ms ease-out; }
.is-pass .mark, .is-fail .mark { animation: bump 380ms cubic-bezier(.3, 1.9, .5, 1); }
@keyframes bump { from { transform: scale(.5); } }
@keyframes spin { to { transform: rotate(360deg); } }

.side footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 28px 24px; }
.towns { display: flex; gap: 8px; min-width: 0; overflow-x: auto; padding: 3px; }
.towns button { flex: none; display: flex; align-items: center; gap: 8px; padding: 0 12px 0 8px; font-weight: 500; }
.towns button[aria-current=true] { border-color: var(--ink); box-shadow: inset 0 0 0 1px var(--ink); }
.towns svg { width: 24px; height: 24px; transform: rotate(-90deg); }
.towns circle { fill: none; stroke: #e4e4e2; stroke-width: 3; }
.towns .part { stroke: var(--ink); stroke-dasharray: 0 1; }
.towns .is-green .part { stroke: var(--good); }
.towns .is-red .part { stroke: var(--bad); }
.acts { display: flex; gap: 8px; margin-inline-start: auto; }
[hidden] { display: none !important; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

@media (max-width: 760px) {
  dialog { height: 94dvh; }
  dialog[open] { grid-template-columns: minmax(0, 1fr); grid-template-rows: 40% minmax(0, 1fr); }
  .map { padding: 16px; }
  .seal { width: 64px; height: 64px; }
  .count { font-size: 40px; }
  .words { font-size: 12px; line-height: 16px; min-height: 32px; max-width: 110px; margin-top: 4px; }
  .is-end .words { font-size: 14px; line-height: 18px; }
  .value small { display: block; margin: 0; line-height: 14px; }
  .side header { padding: 16px 16px 8px; }
  .list { padding: 0 4px; }
  .side footer { padding: 8px 16px 16px; }
}
.is-still, .is-still * { animation: none !important; transition: none !important; }
.is-still .seal path { stroke-dashoffset: 0; }
`
