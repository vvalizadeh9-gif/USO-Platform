import { useState } from 'react'
import KpiList from './KpiList'
import Steps from './Steps'
import UploadPanel from './UploadPanel'
import { isBad, isGood, problemsOf } from './kpis'

const STEP = { upload: 0, kpis: 1, date: 2, send: 3 }

/** The village that is shown: the one that was clicked, else the one that failed. A new upload starts again. */
function useVillage(rows, run) {
  const [picked, setPicked] = useState({ run, id: null })
  const id = picked.run === run ? picked.id : null
  return [rows.find((row) => row.id === id) ?? rows.find(isBad) ?? rows[0], (next) => setPicked({ run, id: next })]
}

function stepOf({ pack, passed, hasDate }) {
  if (passed) return hasDate ? STEP.send : STEP.date
  return pack?.state === 'checking' || pack?.villages ? STEP.kpis : STEP.upload
}

/** One drive test: the steps, one panel that always holds the next thing to do, and the KPIs. */
export default function SiteZip({ site, pack, rows, technologies, isEditable, hasDate, onChoose, onContinue, onStop, onHelp }) {
  const run = pack?.run ?? 0
  const [chosen, choose] = useVillage(rows, run)
  const passed = rows.length > 0 && rows.every(isGood)
  const problems = problemsOf(rows, technologies)
  // Before a ZIP is read the villages and KPIs have nothing to say.
  const hasResults = pack?.state === 'checking' || rows.some((row) => isBad(row) || isGood(row))
  return (
    <div className={`sp-zip${hasResults ? '' : ' is-start'}`}>
      <Steps at={stepOf({ pack, passed, hasDate })} isBad={pack?.state === 'refused' || problems.length > 0} />
      <UploadPanel villages={site.villages} pack={pack} passed={passed} problems={problems} isEditable={isEditable} onChoose={onChoose} onContinue={onContinue} onStop={onStop} onHelp={onHelp} />
      {hasResults && <KpiList rows={rows} technologies={technologies} chosen={chosen} playKey={`${run}:${pack?.state === 'done'}:${chosen.id}`} onChoose={choose} />}
    </div>
  )
}

/** One that was sent: only its KPIs. `brief`: a pass is folded, and of a fail only the villages that failed are open. */
export function SentKpis({ rows: all, technologies, brief = false, onOpen }) {
  const [open, setOpen] = useState(!brief)
  const failed = all.filter((row) => !isGood(row))
  const rows = open || !failed.length ? all : failed
  const [chosen, choose] = useVillage(rows, 0)
  const more = brief && failed.length < all.length && (
    <button type="button" className="wk-link sp-all" aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? 'Show less' : failed.length ? `Show all ${all.length} villages` : 'Show the KPIs of each village'}
    </button>
  )
  if (!open && !failed.length) return <div className="sp-zip is-folded">{more}</div>
  return <div className="sp-zip">{more}<KpiList rows={rows} technologies={technologies} chosen={chosen} playKey={String(chosen.id)} onChoose={choose} onOpen={onOpen} /></div>
}
