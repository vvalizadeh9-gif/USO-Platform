import { RoundButton } from '../../../components/insights-kit/InsightsCard'
import { useTip } from '../../../components/insights-kit/tip'
import { figuresOf, fmtNumber, fmtShare, sizeOf } from './coverageMap'

/** The country or the chosen place: its size in the head, then five steps. */
export default function PlaceCard({ layer, layers, place, data, names, onLayer, onClear, onOpen }) {
  const tip = useTip(), title = place ? place.name : names.whole, source = place ? place.row : data.total, whole = sizeOf(source, 'total')
  return (
    <section className="ik-card is-place ps-card" aria-labelledby="im-place-title">
      <header>
        <div>
          <h2 id="im-place-title" title={place?.rank ? `Rank ${place.rank} of ${place.outOf}` : undefined}>{title}</h2>
          <p>{fmtNumber(whole.villages)} villages in {fmtNumber(whole.sites)} sites</p>
        </div>
        <div className="ik-tools">
          {place && <RoundButton glyph="close" label={`Back to ${names.whole}`} onClick={onClear} />}
          <RoundButton glyph="arrow" label={`${layer.pending}, ${title}: show details`} onClick={onOpen} />
        </div>
      </header>
      <div className="ps-steps" role="group" aria-label={`Steps, ${title}`}>
        <p className="ps-step is-head" aria-hidden="true"><span /><span className="im-national">{place && <><i />{names.national}</>}</span><span /><span>Villages</span><span>Sites</span></p>
        {layers.map((step) => {
          const f = figuresOf(source, step.key), size = sizeOf(source, step.key), national = place ? figuresOf(data.total, step.key).rate : null
          return (
            <button key={step.key} type="button" className="ps-step" aria-pressed={step.key === layer.key} onClick={() => onLayer(step.key)}
              {...tip({ title: step.name, rows: [{ label: `${fmtNumber(f.done)} of ${fmtNumber(f.of)} ${step.of}`, value: fmtShare(f.rate) }, ...(national == null ? [] : [{ label: names.national, value: fmtShare(national) }])] })}>
              <span>{step.name}</span>
              <u className="im-bar" aria-hidden="true"><i className={`is-${step.tone}`} style={{ width: `${f.rate ?? 0}%` }} />{national != null && <s style={{ left: `${national}%` }} />}</u>
              <b>{fmtShare(f.rate)}</b><span>{fmtNumber(size.villages)}</span><span>{fmtNumber(size.sites)}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
