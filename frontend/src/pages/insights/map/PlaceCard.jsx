// The chosen place step by step, or the whole country. Always what is done,
// also when the page shows what is pending. A step opens its layer.
import { RoundButton } from '../../../components/insights-kit/InsightsCard'
import { useTip } from '../../../components/insights-kit/tip'
import { SHAPE_WORDS, figuresOf, fmtNumber, fmtShare, isBehind, sizeOf } from './coverageMap'

/** A Persian name longer than this leaves the line on a narrow card. */
const LONG_NAME = 14
/** An English name longer than this is set smaller, so it is read whole. */
const LONG_TITLE = 20

/**
 * @param {{ layer: object, layers: object[], place: object | null, data: object, shapes: number, names: { whole: string, national: string, total: string },
 *   persian?: string, onLayer: (key: string) => void, onClear: () => void, onOpen: () => void }} props
 *   names.whole: "Whole country" or "Your area"; names.national: what the black line is; names.total: the first step.
 */
export default function PlaceCard({ layer, layers, place, data, shapes, names, persian, onLayer, onClear, onOpen }) {
  const title = place ? place.name : names.whole
  const words = SHAPE_WORDS[layer.shape]
  const source = place ? place.row : data.total
  return (
    <section className="ik-card is-place" aria-labelledby="im-place-title">
      <header>
        <div>
          <h2 id="im-place-title" title={title} className={title.length > LONG_TITLE ? 'is-long' : undefined}>{title}</h2>
          {place ? <About place={place} persian={persian} /> : <p>{shapes} {shapes === 1 ? words.one : words.many}</p>}
        </div>
        <div className="ik-tools">
          {place && <RoundButton glyph="close" label={`Back to ${names.whole}`} onClick={onClear} />}
          <RoundButton glyph="arrow" label={`${layer.pending}, ${title}: show details`} onClick={onOpen} />
        </div>
      </header>
      <div className="im-steps" role="group" aria-label={`Steps, ${title}`}>
        <p className="im-step-head" aria-hidden="true">
          <span /><span>Villages</span><span>Sites</span>
          <span className="im-national">{place && <><i />{names.national}</>}</span>
        </p>
        {place && <p className="im-step"><span>{names.total}</span><Sizes size={sizeOf(source, 'total')} /></p>}
        {(place ? layers : layers.filter((step) => step.key === layer.key)).map((step) => (
          <Step key={step.key} step={step} row={source} national={place ? figuresOf(data.total, step.key).rate : null}
            nationalName={names.national} pressed={step.key === layer.key} onClick={() => onLayer(step.key)} />
        ))}
      </div>
    </section>
  )
}

function About({ place, persian }) {
  const { row, rank, outOf } = place
  return (
    <p>
      {persian && <span className={persian.length > LONG_NAME ? 'im-persian is-long' : 'im-persian'}><bdi lang="fa">{persian}</bdi> · </span>}
      {persian && row.region && `${row.region} · `}
      {rank ? <>Rank <b>{rank}</b> of {outOf}</> : 'Too few to compare'}
    </p>
  )
}

function Sizes({ size }) {
  return (
    <>
      <b className="im-villages">{fmtNumber(size.villages)}<span className="sr-only"> villages, </span></b>
      <span className="im-sites">{fmtNumber(size.sites)}<span className="sr-only"> sites</span></span>
    </>
  )
}

function Step({ step, row, national, nationalName, pressed, onClick }) {
  const tip = useTip()
  const f = figuresOf(row, step.key)
  const content = {
    title: step.name,
    rows: [
      { label: `${fmtNumber(f.done)} of ${fmtNumber(f.of)} ${step.of}`, value: fmtShare(f.rate) },
      ...(national == null ? [] : [{ label: nationalName, value: fmtShare(national) }]),
    ],
  }
  return (
    <button type="button" className="im-step" aria-pressed={pressed} onClick={onClick} {...tip(content)}>
      <span>{step.name}</span>
      <Sizes size={sizeOf(row, step.key)} />
      <u className="im-bar" aria-hidden="true">
        <i className={`is-${step.tone}`} style={{ width: `${f.rate ?? 0}%` }} />
        {national != null && <s style={{ left: `${national}%` }} />}
      </u>
      <b className={isBehind(f.rate, national) ? 'is-behind' : undefined}>
        <span className="sr-only">, </span>{fmtShare(f.rate)}
        <span className="sr-only"> of {step.of}{national != null && `, ${nationalName} ${fmtShare(national)}`}</span>
      </b>
    </button>
  )
}
