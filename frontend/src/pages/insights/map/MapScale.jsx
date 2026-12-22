import { SHAPE_WORDS, bandNames } from './coverageMap'

/** The six colours in the empty south-west corner. One pressed lights its
 * shapes; a colour no shape has cannot be pressed. */
export default function MapScale({ layer, measure, rows, max, band, onBand }) {
  const used = new Set(rows.map((r) => r.band))
  const names = bandNames(measure.form, max)
  return (
    <div className="im-scale">
      <div role="group" aria-label={`Colours. Choose one to light its ${SHAPE_WORDS[layer.shape].many}`}>
        {names.map((name, i) => (
          <button key={i} type="button" aria-pressed={band === i} disabled={!used.has(i)} onClick={() => onBand(i)}>
            <i className={`im-b${i}`} aria-hidden="true" />{name}
          </button>
        )).reverse()}
      </div>
      {used.has(null) && <p><i className="is-hatched" aria-hidden="true" />Too few to compare</p>}
    </div>
  )
}
