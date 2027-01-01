import { SHAPE_WORDS, bandNames } from './coverageMap'
/** One thin line of four colors, with only its two ends written. A press lights the places of that color. */
export default function MapScale({ layer, measure, rows, scale, band, onBand }) {
  const used = new Set(rows.map((r) => r.band)), names = bandNames(measure.form, scale)
  return (
    <div className="sc-key">
      <div role="group" aria-label={`Colors. Choose one to light its ${SHAPE_WORDS[layer.shape].many}`}>
        {names.map((name, i) => <button key={i} type="button" title={name} aria-label={name} aria-pressed={band === i} disabled={!used.has(i)} onClick={() => onBand(i)}><i className={`im-b${i}`} /></button>)}
      </div>
      <p><span>{names[0].split(' to ')[0]}{measure.form === 'pct' && '%'}</span>{used.has(null) && <span><i className="is-hatched" />Too few</span>}<span>{names.at(-1).split(' to ').at(-1)}</span></p>
    </div>
  )
}
