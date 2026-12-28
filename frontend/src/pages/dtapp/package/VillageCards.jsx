import Glyph from '../../../components/insights-kit/Glyph'
import { isBad, isGood } from './kpis'

const MOST_IN_A_ROW = 5

/** The villages by name, each with one mark. The chosen one is shown under them. */
export default function VillageCards({ rows, chosen, onChoose }) {
  const isChecked = rows.some((row) => isBad(row) || isGood(row))
  return (
    <div className="sp-places" role="group" aria-label="Villages" style={{ '--columns': Math.min(rows.length, MOST_IN_A_ROW) }}>
      {rows.map((row) => (
        <button key={row.id} type="button" className={isBad(row) ? 'is-bad' : undefined} title={row.name} disabled={!isChecked} aria-pressed={isChecked && row === chosen} onClick={() => onChoose(row.id)}>
          <bdi>{row.name}</bdi>
          {isBad(row) && <><Glyph name="close" size={16} /><span className="sr-only">failed</span></>}
          {isGood(row) && <><Glyph name="tick" size={16} /><span className="sr-only">passed</span></>}
        </button>
      ))}
    </div>
  )
}
