import Glyph from '../../../components/insights-kit/Glyph'
import { shown } from '../../../components/report-check/reportItems'
import KpiPicture from './KpiPicture'
import { NAMES } from './kpis'

/** One KPI: its title and unit, its threshold, its result, and its picture. */
function Box({ item, answer, order }) {
  const tone = answer ? (answer.ok ? 'good' : 'bad') : 'open'
  const [limit, unit] = shown(item.limit, item.unit).split(' ')
  const measured = answer?.value == null ? 'None' : shown(answer.value, item.unit).split(' ')[0]
  return (
    <li className={`kp-box is-${tone}`} style={{ '--order': order }}>
      <strong>{NAMES[item.word]}{unit && <small> {unit}</small>}</strong>
      <span className="kp-needs"><i>min </i>{limit}</span>
      {answer && <b>{measured}</b>}
      {answer && <span className="sr-only">{answer.ok ? 'passed' : 'failed'}</span>}
      <KpiPicture item={item} answer={answer} />
    </li>
  )
}

/** A row for each technology. A KPI that passed is green, one that failed is red. */
export default function KpiBoxes({ techs }) {
  const starts = techs.map((_, n) => techs.slice(0, n).reduce((sum, t) => sum + t.kpis.length, 0))
  return (
    <div className="kp" style={{ '--rows': techs.length }}>
      {techs.map(({ tech, kpis, tone }, n) => (
        <section key={tech} className={`kp-tech is-${tone || 'open'}`} aria-label={tech}>
          <h4>{tech}{tone && <Glyph name={tone === 'good' ? 'tick' : 'close'} size={16} />}</h4>
          <ul>{kpis.map((kpi, k) => <Box key={kpi.item.label} {...kpi} order={starts[n] + k} />)}</ul>
        </section>
      ))}
    </div>
  )
}
