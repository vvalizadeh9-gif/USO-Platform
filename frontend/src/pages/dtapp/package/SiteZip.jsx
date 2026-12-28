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
  return (
    <div className="sp-zip">
      <Steps at={stepOf({ pack, passed, hasDate })} isBad={pack?.state === 'refused' || problems.length > 0} />
      <UploadPanel villages={site.villages} pack={pack} passed={passed} problems={problems} isEditable={isEditable} onChoose={onChoose} onContinue={onContinue} onStop={onStop} onHelp={onHelp} />
      <KpiList rows={rows} technologies={technologies} chosen={chosen} playKey={`${run}:${pack?.state === 'done'}:${chosen.id}`} onChoose={choose} />
    </div>
  )
}

/** One that was sent: only its KPIs. */
export function SentKpis({ rows, technologies, onOpen }) {
  const [chosen, choose] = useVillage(rows, 0)
  return <div className="sp-zip"><KpiList rows={rows} technologies={technologies} chosen={chosen} playKey={String(chosen.id)} onChoose={choose} onOpen={onOpen} /></div>
}
