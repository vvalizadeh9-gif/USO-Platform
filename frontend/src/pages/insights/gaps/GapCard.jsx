import { Link } from 'react-router-dom'
import InsightsCard from '../../../components/insights-kit/InsightsCard'
import { shamsiDayLabelEn } from '../../../lib/shamsi'
import GapTile from './GapTile'
import { notTested } from './model'

/**
 * One card with its two gaps, ICT over CRA.
 *
 * @param {{ card: object, data: object, canImport: boolean, onOpen: (key: string) => void }} props
 *   data: the `/gaps/overview` answer.
 */
export default function GapCard({ card, data, canImport, onOpen }) {
  const imported = data.last_mojri_import
  const stamp = card.mojri && imported && <span className="ik-quiet">Import {shamsiDayLabelEn(imported)}</span>
  return (
    <InsightsCard area="gaps" title={card.title} tools={stamp || undefined}>
      {card.mojri && !imported
        ? <NoImport canImport={canImport} />
        : card.gaps.map((key) => <GapTile key={key} gapKey={key} figure={data.gaps[key]} untested={notTested(key, data.gaps)} onOpen={() => onOpen(key)} />)}
    </InsightsCard>
  )
}

function NoImport({ canImport }) {
  return (
    <div className="gaps-empty">
      <b>No Mojri import yet</b>
      <span>The check appears after the first import.</span>
      {canImport && <Link className="ik-second-button" to="/admin/data">Import tracker</Link>}
    </div>
  )
}
