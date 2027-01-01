import iranMap from '../insights/map/iranMap.json'

const SHAPES = Object.values(iranMap.provinces)
const STEPS = [[1.075, 'up'], [1, 'same'], [0.97, 'less'], [0.925, 'least']]
const stepOf = (factor) => STEPS.find(([f]) => Math.abs(f - factor) < 0.001)?.[1] ?? 'same'
const changeText = (factor) => (factor === 1 ? 'Full price' : `${factor > 1 ? '+' : '−'}${Math.abs(Math.round((factor - 1) * 1000) / 10)}%`)

/** Iran by price: the factor of every province, and where category A is fixed. Press one to see its prices. */
export default function PriceMap({ provinces, chosen, onChoose }) {
  const factors = [...new Set(Object.values(provinces).map((p) => p.factor))].sort((a, b) => b - a)
  const shape = SHAPES.find((p) => p.en === chosen)
  return (
    <section className="ik-card po-map" aria-labelledby="po-map">
      <header><div><h2 id="po-map">Region</h2><p>Press a province to see its price.</p></div></header>
      <svg viewBox={iranMap.viewBox} role="group" aria-label="Price by province">
        {SHAPES.map((p) => {
          const rule = provinces[p.en]
          return <path key={p.en} className={`is-${stepOf(rule?.factor ?? 1)}`} d={p.path} role="button" tabIndex={-1} aria-pressed={p.en === chosen} onClick={() => onChoose(p.en)}><title>{`${p.en}: ${changeText(rule?.factor ?? 1)}${rule?.forced ? `, always ${rule.forced}` : ''}`}</title></path>
        })}
        {shape && <path className="is-chosen" d={shape.path} aria-hidden="true" />}
        {SHAPES.filter((p) => provinces[p.en]?.forced).map((p) => <text key={p.en} x={p.label[0]} y={p.label[1]} aria-hidden="true">{provinces[p.en].forced}</text>)}
      </svg>
      <ul>
        {factors.map((f) => <li key={f} className={provinces[chosen]?.factor === f ? 'is-here' : undefined}><i className={`is-${stepOf(f)}`} />{changeText(f)}<span>{Object.values(provinces).filter((p) => p.factor === f).length} provinces</span></li>)}
      </ul>
      <p className="po-say"><b>A</b> Every contractor is paid category A here.</p>
    </section>
  )
}
