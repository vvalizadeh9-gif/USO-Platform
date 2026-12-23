import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Glyph from '../../../components/insights-kit/Glyph'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { auditWords } from '../../../lib/auditLog'
import useDebounced from '../../../lib/useDebounced'
import { useReads } from '../../../lib/useReads'
import { PageWait } from '../kit/AdminPage'
import { Find, Link, Quiet } from '../kit/parts'
import { dayText, timeText } from '../kit/words'

const KINDS = [['', 'All'], ['signin', 'Sign-in'], ['people', 'People'], ['work', 'Work'], ['settings', 'Settings'], ['data', 'Data']].map(([value, label]) => ({ value, label }))
const PAGE = 50
const MOST = 200

/** Everything that happened, by day. */
export default function Story({ seesActivity }) {
  const navigate = useNavigate()
  const [kind, setKind] = useState('')
  const [find, setFind] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [offset, setOffset] = useState(0)
  const search = useDebounced(find.trim(), 300)
  const { data, error, reload } = useReads([{ url: '/admin/audit-logs', params: { limit, offset, ...(kind && { kind }), ...(search && { search }) } }])
  const start = (set) => (value) => { set(value); setLimit(PAGE); setOffset(0) }
  const rows = data?.[0].items ?? []
  const total = data?.[0].total ?? 0
  const days = [...new Set(rows.map((e) => dayText(e.created_at)))]
  // Longer on one page first, then page by page: the server gives 200 at most.
  const older = () => { if (limit < MOST) setLimit(Math.min(MOST, limit + PAGE)); else setOffset(offset + MOST) }
  return (
    <section className="adm-card adm-story" aria-label="History">
      <header>
        <h2>History</h2>
        <WordSwitch small label="Kind" value={kind} onChange={start(setKind)} options={KINDS} />
        <Find label="Find in the history" placeholder="A name or a word" value={find} onChange={start(setFind)} />
        {seesActivity && <Link onClick={() => navigate('/admin/activity')}>User activity</Link>}
      </header>
      {!data && <PageWait error={error} onRetry={reload} />}
      {offset > 0 && <Quiet onClick={() => setOffset(offset - MOST)}>Show newer</Quiet>}
      {days.map((day) => (
        <div key={day} className="adm-day">
          <h3>{day}</h3>
          <ul>
            {rows.filter((e) => dayText(e.created_at) === day).map((e) => {
              const { who, did } = auditWords(e)
              const bad = e.result === 'Failure'
              return <li key={e.id} className={bad ? 'is-bad' : ''}><time dateTime={e.created_at}>{timeText(e.created_at)}</time><span>{bad && <Glyph name="warning" size={18} />}<b>{who}</b> {did}</span></li>
            })}
          </ul>
        </div>
      ))}
      {data && !rows.length && <p className="adm-hint">Nothing like that happened.</p>}
      {offset + rows.length < total && <Quiet onClick={older}>Show older</Quiet>}
    </section>
  )
}
