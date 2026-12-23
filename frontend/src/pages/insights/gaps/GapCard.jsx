import { Link } from 'react-router-dom'
import InsightsCard from '../../../components/insights-kit/InsightsCard'
import { shamsiDayLabelEn } from '../../../lib/shamsi'
import GapTile from './GapTile'
import { notTested } from './model'

/**
 * One card with its two gaps, ICT over CRA.
 *
 * @param {{ card: object, data: object, size: number, rows: number, canImport: boolean, onOpen: (key: string) => void }} props
 *   data: the `/gaps/overview` answer; rows: how many rows of squares.
 */
export default function GapCard({ card, data, size, rows, canImport, onOpen }) {
  const imported = data.last_mojri_import
  const stamp = card.mojri && imported && <span className="ik-quiet">Import {shamsiDayLabelEn(imported)}</span>
  return (
    <InsightsCard area="gaps" title={card.title} tools={stamp || undefined}>
      {card.mojri && !imported
        ? <NoImport canImport={canImport} />
        : card.gaps.map((key) => <GapTile key={key} gapKey={key} figure={data.gaps[key]} untested={notTested(key, data.gaps)} size={size} rows={rows} onOpen={() => onOpen(key)} />)}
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
