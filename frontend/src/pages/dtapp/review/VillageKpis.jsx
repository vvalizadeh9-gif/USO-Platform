import { useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { itemsOf, shown } from '../../../components/report-check/reportItems'
import { Facts } from '../cells'
import VillageCards from '../package/VillageCards'
import { NAMES, answerOf, heightOf, isBad, LIMIT_AT, toneOf } from '../package/kpis'

/** One KPI: its name, the result in large figures, and how far it stands from
 * its limit, the line in the bar. */
function Kpi({ item, answer }) {
  const tone = answer ? (answer.ok ? 'good' : 'bad') : 'open'
  const [value, unit] = answer?.value == null ? ['None', ''] : shown(answer.value, item.unit).replace('%', ' %').split(' ')
  return (
    <li className={`vk-kpi is-${tone}`}>
      <span className="vk-name"><b>{NAMES[item.word]}</b><small>min {shown(item.limit, item.unit)}</small></span>
      <span className="vk-value">{answer ? <><b>{value}</b> {unit}</> : 'Not checked'}{answer && !answer.ok && <span className="sr-only"> failed</span>}</span>
      <u aria-hidden="true" style={{ '--limit': `${LIMIT_AT * 100}%` }}>{answer && <i style={{ width: `${heightOf(answer.value, item) * 100}%` }} />}</u>
    </li>
  )
}

/**
 * Every KPI of one village on one screen: a card for each technology, the same
 * KPI on the same line in each. The villages are above, a failed one is open first.
 * @param {{ rows: object[], technologies: string[], facts: [string, React.ReactNode][], onOpen: (villageId: number) => void }} props
 */
export default function VillageKpis({ rows, technologies, facts, onOpen }) {
  const [picked, setPicked] = useState(null)
  const chosen = rows.find((row) => row.id === picked) ?? rows.find(isBad) ?? rows[0]
  if (!chosen) return null
  const items = itemsOf({ rows, technologies })
  const techs = [...new Set(items.map((item) => item.tech))].map((tech) => {
    const kpis = items.filter((item) => item.tech === tech).map((item) => ({ item, answer: answerOf(chosen, item) }))
    return { tech, kpis, passed: kpis.filter((kpi) => kpi.answer?.ok).length, tone: toneOf(kpis.map((kpi) => kpi.answer)) }
  })
  const about = (
    <section className="vk-about" aria-label="About this test">
      <Facts facts={facts} />
      {chosen.canOpen && <button type="button" className="ik-second-button" onClick={() => onOpen(chosen.id)}><Glyph name="download" size={16} />Report of this village</button>}
    </section>
  )
  return (
    <div className="vk" tabIndex={0} role="region" aria-label={`KPIs of ${chosen.name}`}>
      {rows.length > 1 && <VillageCards rows={rows} chosen={chosen} onChoose={setPicked} />}
      <div className="vk-techs" style={{ '--techs': techs.length }}>
        {techs.map(({ tech, kpis, passed, tone }, n) => (
          <div key={tech} className="vk-column">
            <section className="vk-tech" aria-label={tech}>
              <h3 className={`is-${tone || 'open'}`}>{tech}<span>{passed} of {kpis.length} passed</span></h3>
              <ul>{kpis.map((kpi) => <Kpi key={kpi.item.label} {...kpi} />)}</ul>
            </section>
            {n === 0 && about}
          </div>
        ))}
      </div>
    </div>
  )
}
