import { useEffect, useState } from 'react'
import SortList from '../../components/work-kit/SortList'
import WorkCard from '../../components/work-kit/WorkCard'
import { canUndo, secondsLeft, useActionLog } from '../../lib/actionLog'
import { NothingHere } from './DtAppPage'
import ListHead from './ListHead'

const CLOCK = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
const NO_SORT = { key: '', dir: 1 }
const keyOf = (action) => action.id

/** The present time, every second while something can still be undone. */
function useClock(running) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return undefined
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [running])
  return now
}

function UndoCell({ action, now, busy, onUndo }) {
  if (action.status === 'undone') return <span className="dta-quiet">Undone</span>
  if (!canUndo(action, now)) return null
  return (
    <>
      <button type="button" className="wk-link" disabled={busy} onClick={() => onUndo(action)}>Undo</button>
      <span className="dta-quiet"> {secondsLeft(action, now)} s left</span>
    </>
  )
}

/** What you assigned, confirmed or sent back, with Undo for two minutes. */
export default function MyActions({ busy, onUndo }) {
  const actions = useActionLog()
  const now = useClock(actions.some((action) => canUndo(action)))
  if (!actions.length) return <NothingHere title="No actions yet">What you assign, confirm or send back appears here, with Undo for 2 minutes.</NothingHere>
  const columns = [
    { key: 'at', label: 'Time', className: 'dta-c-day', sortable: false, cell: (action) => CLOCK.format(action.at) },
    { key: 'what', label: 'Action', sortable: false, cell: (action) => <bdi title={action.label}>{action.label}</bdi> },
    { key: 'undo', label: 'Undo', className: 'dta-c-undo', sortable: false, cell: (action) => <UndoCell action={action} now={now} busy={busy} onUndo={onUndo} /> },
  ]
  return (
    <div className="wk-work dta-one">
      <WorkCard label="Your actions" head={<ListHead />}><SortList label="Your actions" rows={actions} rowKey={keyOf} columns={columns} sort={NO_SORT} onSort={() => {}} /></WorkCard>
    </div>
  )
}
