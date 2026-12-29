import { itemsOf } from '../../../components/report-check/reportItems'
import KpiBoxes from './KpiBoxes'
import VillageCards from './VillageCards'
import { answerOf, toneOf } from './kpis'

/** The villages of a site, and under them the KPIs of the chosen one. */
export default function KpiList({ rows, technologies, chosen, playKey, onChoose, onOpen }) {
  const items = itemsOf({ rows, technologies })
  const techs = [...new Set(items.map((i) => i.tech))].map((tech) => {
    const kpis = items.filter((i) => i.tech === tech).map((item) => ({ item, answer: answerOf(chosen, item) }))
    return { tech, kpis, tone: toneOf(kpis.map((k) => k.answer)) }
  })
  return (
    <section className="sp-list" aria-label="KPI result">
      <h3 className="sr-only">KPIs of <bdi>{chosen.name}</bdi></h3>
      {rows.length > 1 && <VillageCards rows={rows} chosen={chosen} onChoose={onChoose} />}
      <KpiBoxes key={playKey} techs={techs} />
      {onOpen && chosen.canOpen && <button type="button" className="wk-link sp-open" onClick={() => onOpen(chosen.id)}>Open report</button>}
    </section>
  )
}
