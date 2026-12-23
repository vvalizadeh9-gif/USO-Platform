/** Styles of <uep-village-drive>, inside its shadow root. */
export default `
:host([compact]) { flex: none; } :host([compact]) .table { display: none; }
:host { --ink: #1d1d1f; --good: #0a7a55; --lit: #17b57d; --bad: #c4232b; --sub: #6a6a70; --line: #ececea;
  display: flex; flex-direction: column; flex: 1; min-height: 0; color: var(--ink); font-size: 14px; line-height: 20px; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }

.scene { position: relative; flex: none; height: clamp(132px, 46vh - 135px, 340px); margin: 0 12px; border-radius: 20px; overflow: hidden; isolation: isolate; background: #ffe58a; }
.scene.is-over { box-shadow: 0 0 0 3px var(--ink); }
.scene > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
svg { --wall: #f8ecd4; --shade: #e3cfa8; --gap: #5b4234; --leaf: #3f8558; --trunk: #8a6242; --mast: #d2473f; --far: #f2c052; --near: #e2a55c; --ground: #d49560; --mound: #c5834f; }
svg.is-night { --wall: #6c6a9c; --shade: #504f80; --gap: #ffd84a; --leaf: #2b5a5c; --trunk: #45416b; --mast: #b9b7e0; --far: #333670; --near: #2a2d62; --ground: #21244f; --mound: #1b1e44; }
svg.is-dull { --far: #d3cdbf; --near: #bdb5a5; --ground: #a89e8d; }
svg :is(path, rect, circle, ellipse) { transition: fill 900ms, stroke 900ms; }
.night, .stars { opacity: 0; transition: opacity 1100ms; }
.is-night :is(.night, .stars) { opacity: 1; }
.stars { fill: #fff; }
.sun { fill: #fff8dc; transition: transform 1300ms cubic-bezier(.5, 0, .3, 1), fill 900ms; }
.is-night .sun { fill: #f4f1ff; transform: translateY(-14px) scale(1); }
.clouds { fill: #fff; opacity: .75; animation: drift 46s infinite alternate linear; transition: opacity 900ms; }
.is-night .clouds { opacity: .08; }
@keyframes drift { to { transform: translateX(-90px); } }
.far { fill: var(--far); } .near { fill: var(--near); } .ground { fill: var(--ground); } .mound { fill: var(--mound); }
.wall { fill: var(--wall); } .shade { fill: var(--shade); } .gap { fill: var(--gap); } .slit { stroke: var(--gap); stroke-width: 1.6; }
.leaf { fill: var(--leaf); } .leaf-line { fill: none; stroke: var(--leaf); stroke-width: 4; stroke-linecap: round; } .trunk { fill: none; stroke: var(--trunk); stroke-width: 4; }
.bushes { fill: var(--mound); }
.road { fill: none; stroke: #38363a; stroke-width: 27; } .lane { fill: none; stroke: rgb(255 255 255 / .4); stroke-width: 1.6; stroke-dasharray: 12 13; }
.trail { fill: none; stroke: #3fe0a0; stroke-width: 7; stroke-linecap: round; stroke-dasharray: 0 14; }

/* A village without service is pale; with it, its colours and its tower come alive. */
.town.is-off { --wall: #e3d8c2; --shade: #cfc2a8; --gap: #9a8b78; --leaf: #a7a076; --trunk: #ab9678; --mast: #a79c8c; }
.mast { fill: none; stroke: var(--mast); stroke-width: 1.8; } .mast .plate { stroke-width: 3; stroke-linecap: round; }
.mast path { fill: none; stroke: var(--mast); }
.lamp { fill: #a79c8c; } .ring-off { fill: none; stroke: rgb(255 255 255 / .75); stroke-width: 4; opacity: 0; } .ring { fill: none; stroke: var(--lit); stroke-width: 4; stroke-dasharray: 0 2; opacity: 0; transition: none !important; }
.is-tested :is(.ring, .ring-off) { opacity: 1; } .is-tested .lamp { fill: var(--lit); animation: blink 500ms infinite alternate; }
@keyframes blink { to { opacity: .3; } }
.waves circle { fill: none; stroke: var(--lit); stroke-width: 2.6; opacity: 0; transform-box: fill-box; transform-origin: center; }
.is-tested .waves circle { animation: wave 1200ms infinite ease-out; }
.is-good .waves circle { animation: wave 2600ms infinite ease-out; }
.is-night .waves circle { stroke: #7df0c2; }
.waves circle:nth-child(2) { animation-delay: 260ms !important; } .waves circle:nth-child(3) { animation-delay: 520ms !important; }
@keyframes wave { 0% { opacity: 0; transform: scale(.4); } 35% { opacity: .85; } 80%, 100% { opacity: 0; transform: scale(1.25); } }
.badge > g { transform: scale(0); transition: transform 520ms cubic-bezier(.3, 2, .5, 1); } .badge circle { fill: var(--good); stroke: #fff; stroke-width: 2.5; } .badge path { fill: none; stroke: #fff; stroke-width: 3.2; stroke-linecap: round; stroke-linejoin: round; }
:is(.is-good, .is-bad) .badge > g { transform: scale(1); } .is-bad .badge circle { fill: var(--bad); }
.is-good .badge .no, .is-bad .badge .yes { display: none; }

.under { fill: rgb(0 0 0 / .28); }
.dust circle { fill: #f6e3c0; opacity: 0; } .is-moving .dust circle { animation: dust 620ms infinite ease-out; } .dust circle:nth-child(2) { animation-delay: 180ms !important; } .dust circle:nth-child(3) { animation-delay: 360ms !important; }
@keyframes dust { from { opacity: .8; } to { opacity: 0; transform: translate(-14px, -8px); } }
.is-moving .body { animation: bounce 300ms infinite alternate ease-in-out; }
@keyframes bounce { to { transform: translateY(-1.6px); } }
.lights path { fill: #ffd84a; opacity: 0; }
.is-party .lights path { animation: float 3000ms ease-out both; }
@keyframes float { 0% { opacity: 0; translate: 0 0; } 25% { opacity: 1; } 100% { opacity: 0; translate: 18px -190px; } }

.hud { position: absolute; top: 14px; left: 20px; display: flex; align-items: center; gap: 12px; pointer-events: none; transition: color 900ms; }
.is-night ~ .hud { color: #fff; }
.hud b { display: block; font-family: var(--uep-font-title, inherit); font-size: clamp(30px, 5.4vh, 48px); line-height: 1.05; font-weight: 600; letter-spacing: -.03em; font-variant-numeric: tabular-nums; }
.hud p { margin: 2px 0 0; text-align: left; font-weight: 500; font-variant-numeric: tabular-nums; }
.seal { width: 52px; height: 52px; display: none; } .seal circle { fill: var(--good); } .seal.is-bad circle { fill: var(--bad); }
.seal path { fill: none; stroke: #fff; stroke-width: 4.5; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1; stroke-dashoffset: 1; }
.seal.is-on { display: block; animation: pop 520ms cubic-bezier(.3, 1.8, .5, 1); } .seal.is-on path { animation: draw 380ms 220ms forwards ease-out; }
.seal .no, .seal.is-bad .yes { display: none; } .seal.is-bad .no { display: inline; }
@keyframes pop { from { transform: scale(0); } } @keyframes draw { to { stroke-dashoffset: 0; } }
.names span { position: absolute; bottom: 5px; max-width: 130px; overflow: hidden; padding: 1px 9px; border-radius: 99px; background: rgb(255 255 255 / .88); font-size: 13px; line-height: 20px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; transform: translateX(-50%); transition: background 300ms; }
.names .is-now { background: #ffcb05; }

button { height: 32px; padding: 0 12px; border: 1px solid #c9c9cc; border-radius: 10px; background: #fff; color: var(--ink); font: inherit; font-weight: 600; cursor: pointer; transition: background 160ms, transform 160ms; }
button:hover { background: #f4f4f2; } button:active { transform: scale(.96); } button:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
.scene > .add { position: absolute; top: 14px; right: 14px; height: 40px; padding: 0 18px; border: 0; border-radius: 14px; background: var(--ink); color: #fff; }

.table { flex: 1; min-height: 0; margin-top: 8px; padding: 0 12px 8px; overflow: auto; scrollbar-width: thin; }
table { width: 100%; min-width: 700px; table-layout: fixed; border-collapse: collapse; font-variant-numeric: tabular-nums; }
th, td { padding: 0; font-weight: 400; text-align: center; }
thead th { position: sticky; top: 0; z-index: 1; padding: 6px 2px 8px; background: #fff; color: var(--sub); font-size: 12px; line-height: 16px; vertical-align: bottom; }
thead b { display: block; color: var(--ink); font-size: 14px; line-height: 20px; font-weight: 600; min-height: 20px; }
thead small { display: block; font-size: 11px; letter-spacing: -.02em; white-space: nowrap; }
thead th:first-child { width: 142px; } thead th:last-child { width: 86px; }
tbody th { padding: 8px; text-align: left; }
tbody th > * { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
tbody th b { font-weight: 600; } tbody th small { color: var(--sub); font-size: 12px; line-height: 16px; }
tbody tr.row { border-top: 1px solid var(--line); transition: background 300ms; } tbody tr.is-now { background: #fff8de; }
.first { border-left: 1px solid var(--line); }
.cell { height: 54px; }
.cell svg { display: block; width: 22px; height: 22px; margin: 0 auto 2px; overflow: visible; }
.cell span { font-size: 12px; line-height: 16px; opacity: 0; transition: opacity 200ms; }
.cell .o { fill: none; stroke: #dcdcd9; stroke-width: 2; transition: fill 200ms, stroke 200ms; }
.cell .g { fill: none; stroke: #fff; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1; stroke-dashoffset: 1; }
.cell .s { fill: none; stroke: var(--ink); stroke-width: 2; stroke-linecap: round; stroke-dasharray: 14 60; opacity: 0; transform-origin: center; }
.cell.is-now .s { opacity: 1; animation: spin 600ms infinite linear; }
.cell:is(.is-now, .is-pass, .is-fail) span { opacity: 1; }
.is-pass .o { fill: var(--good); stroke: var(--good); } .is-fail .o { fill: var(--bad); stroke: var(--bad); }
:is(.is-pass .yes, .is-fail .no).g { stroke-dashoffset: 0; transition: stroke-dashoffset 260ms 40ms ease-out; }
:is(.is-pass, .is-fail) > svg { animation: bump 360ms cubic-bezier(.3, 2, .5, 1); }
.is-fail { background: #ffeceb; } .is-fail span { color: var(--bad); font-weight: 700; }
@keyframes bump { from { transform: scale(.4); } } @keyframes spin { to { transform: rotate(360deg); } }
.act { padding: 0 2px 0 6px; text-align: right; white-space: nowrap; }
.way { display: flex; align-items: center; gap: 14px; height: 54px; padding: 0 4px 0 12px; text-align: left; }
.way i { position: relative; flex: 1; height: 10px; overflow: hidden; border-radius: 9px; background: #ececea; }
.way i::after { content: ''; position: absolute; inset: 0; width: calc(var(--up, 0) * 100%); border-radius: inherit; background: linear-gradient(90deg, #ffcb05, #ffdf6b, #ffcb05) 0 / 200% 100%; animation: shine 1200ms infinite linear; }
@keyframes shine { from { background-position: 200% 0; } to { background-position: 0 0; } }
.way b { min-width: 46px; font-size: 16px; font-weight: 600; } .way small { color: var(--sub); font-size: 13px; white-space: nowrap; }
.empty { width: 100%; height: 40px; border: 1.5px dashed #bdbdc0; font-weight: 500; }
.empty:hover, tr.is-over .empty { border-color: var(--ink); background: #fff8de; }
.wrong { color: var(--bad); font-weight: 500; } .plain { color: var(--sub); }
.note td { padding: 0 8px 8px; color: var(--sub); font-size: 13px; line-height: 18px; text-align: left; }
.left { margin: 10px 8px 4px; color: var(--sub); font-size: 12px; line-height: 16px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

@media (max-height: 700px) { :host { overflow: auto; } .table { flex: none; } }
@media (max-width: 760px) {
  .scene { height: 210px; }
  .hud { left: 14px; } .hud b { font-size: 28px; } .hud p { max-width: 190px; font-size: 13px; line-height: 16px; }
  .names span { font-size: 11px; max-width: 84px; padding-inline: 6px; }
  thead th:first-child { width: 104px; } .scene > .add { height: 36px; padding: 0 12px; }
  tbody th { position: sticky; left: 0; background: #fff; }
}
.is-still, .is-still * { animation-duration: 1ms !important; animation-iteration-count: 1 !important; animation-delay: 0ms !important; transition: none !important; }
`
