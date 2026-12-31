import { useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import VillageKpis from './VillageKpis'
import CheckDetails from './CheckDetails'
import { notesOf, resultLine, sentLine } from './reportSummary'
import '../../../styles/site-package.css'

/**
 * The result of one sent drive test, drawn as the contractor saw it: one line
 * with the answer, then the villages and their KPIs.
 * @param {{ siteCode: string, rows: object[], technologies: string[], compact?: boolean, facts: [string, React.ReactNode][],
 *   onDownload: () => void, onOpen: (villageId: number) => void }} props  compact: only the line
 */
export default function ReviewResult({ siteCode, rows, technologies, compact = false, facts, onDownload, onOpen }) {
  const [details, setDetails] = useState(false)
  const { tone, icon, title, village } = resultLine(rows, technologies)
  const notes = notesOf(rows)
  return (
    <div className={`sp-review${compact ? ' is-compact' : ''}`}>
      <section className={`sp-panel is-${tone}`} aria-label="Result">
        <span className="sp-tile"><Glyph name={icon} size={26} /></span>
        <div><b>{village && <><bdi>{village}</bdi>: </>}{title}</b><span>{sentLine(rows)}</span></div>
        <button type="button" className="ik-second-button" onClick={() => setDetails(true)}>Check details{notes > 0 && ` (${notes})`}</button>
        <button type="button" className="ik-second-button" onClick={onDownload}><Glyph name="download" size={16} />Download</button>
      </section>
      {!compact && <VillageKpis rows={rows} technologies={technologies} facts={facts} onOpen={onOpen} />}
      {details && <CheckDetails siteCode={siteCode} rows={rows} onClose={() => setDetails(false)} />}
    </div>
  )
}
