import { useState } from 'react'
import { useReads } from '../../../lib/useReads'
import { useAdmin } from './adminContext'
import { PageWait } from './AdminPage'
import { Link, Quiet, Sheet } from './parts'
import { dayText, timeText } from './words'

const PAGE = 50
const MOST = 200

/**
 * What changed, newest first, a day at a time. `rows(data)` makes
 * `[{ key, at, who, did, undo? }]` of the answer; `undo()` takes that change
 * back.
 */
export default function HistorySheet({ title, url, rows, onUndone, onClose }) {
  const { say, fail } = useAdmin()
  const [limit, setLimit] = useState(PAGE)
  const { data, error, reload } = useReads([{ url, params: { limit } }])
  const [busy, setBusy] = useState(false)
  const list = data ? rows(data[0]) : null
  const days = [...new Set(list?.map((r) => dayText(r.at)))]
  const undo = async (row) => {
    setBusy(true)
    try { await row.undo(); say('Undone'); await Promise.all([reload(), onUndone?.()]) } catch (err) { fail(err) }
    setBusy(false)
  }
  return (
    <Sheet label={title} onClose={onClose}>
      <h2 className="adm-huge">{title}</h2>
      {!list && <PageWait error={error} onRetry={reload} />}
      {list?.length === 0 && <p className="adm-hint">Nothing changed yet.</p>}
      {days.map((day) => (
        <div key={day} className="adm-day">
          <h3>{day}</h3>
          <ul>{list.filter((r) => dayText(r.at) === day).map((r) => (
            <li key={r.key} className={r.bad ? 'is-bad' : ''}><time>{timeText(r.at)}</time><span><b>{r.who}</b> {r.did}{r.undo && <> <Link disabled={busy} onClick={() => undo(r)}>Undo</Link></>}</span></li>
          ))}</ul>
        </div>
      ))}
      {list?.length >= limit && limit < MOST && <Quiet onClick={() => setLimit(limit + PAGE)}>Show older</Quiet>}
    </Sheet>
  )
}
