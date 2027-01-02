import { useMemo, useState } from 'react'
import SortList from '../../../components/work-kit/SortList'
import WorkCard from '../../../components/work-kit/WorkCard'
import { BASE_VALUES, Chip, Fa, PROVINCE_COLUMN, siteColumn } from '../cells'
import { NothingHere } from '../DtAppPage'
import ListHead from '../ListHead'
import { shortDay, teamLabel } from '../words'
import { MANY_MOVES, NEXT_CHECK } from './fixWords'
import { Moves } from './FixParts'
import Pager from './Pager'
import { usePages } from './usePages'

const KINDS = [['all', 'All', () => true], ['resolved', 'Resolved', (row) => row.resolved], ['sent', 'Sent to others', (row) => !row.resolved]]
const keyOf = (row) => row.id

function NextCheck({ row }) {
  const words = NEXT_CHECK[row.next_check]
  if (!words) return null
  return words.tone ? <Chip tone={words.tone}>{words.text}</Chip> : <span className="dta-quiet">{words.text}</span>
}

const problem = { key: 'problem', label: 'Problem', cell: (row) => row.category }
const received = { key: 'received', label: 'Received', className: 'dta-c-date', cell: (row) => shortDay(row.received_at) }
const finished = { key: 'finished', label: 'Finished', className: 'dta-c-date', cell: (row) => shortDay(row.finished_at) }
const days = { key: 'days', label: 'Days', className: 'fx-c-days', cell: (row) => row.days }
const next = { key: 'next', label: 'Next check', cell: (row) => <NextCheck row={row} /> }
const didText = (row) => (row.resolved ? 'Resolved' : `Sent to ${row.sent_to ?? 'the PM'}`)

const TEAM_COLUMNS = [siteColumn(), PROVINCE_COLUMN, problem, received, finished, days,
  { key: 'did', label: 'What you did', cell: (row) => <span title={row.comment ?? undefined}>{didText(row)}</span> }, next]
const PM_COLUMNS = [siteColumn(), PROVINCE_COLUMN, problem,
  { key: 'team', label: 'Fixed by', cell: (row) => teamLabel(row.owner_role) }, received, finished, days,
  { key: 'moves', label: 'Moves', className: 'fx-c-days', cell: (row) => <Moves count={row.moves} many={MANY_MOVES} /> },
  { key: 'comment', label: 'Comment', cell: (row) => row.comment && <span title={row.comment}><Fa>{row.comment}</Fa></span> }, next]

export const PAST_VALUES = {
  ...BASE_VALUES, problem: (row) => row.category ?? '', received: (row) => row.received_at ?? '', finished: (row) => row.finished_at ?? '',
  days: (row) => row.days, next: (row) => row.next_check ?? '', did: didText, team: (row) => row.owner_role ?? '', moves: (row) => row.moves ?? 0, comment: (row) => row.comment ?? '',
}
export const PAST_SORT = { key: 'finished', dir: -1 }
export const PAST_DESC = ['finished', 'received', 'days', 'moves']

/** What is over: a team's own sites, or every resolved problem for the PM.
 * @param {{ of: 'team' | 'pm', rows: object[], table: object }} props */
export default function PastFixes({ of, rows, table }) {
  const [kind, setKind] = useState('all')
  const shown = useMemo(() => table.shown.filter(KINDS.find(([key]) => key === kind)[2]), [table.shown, kind])
  const pages = usePages(shown)
  if (!rows.length) return <NothingHere title="No history" />
  return (
    <div className="wk-work dta-one fx-board">
      <WorkCard label="History" head={<ListHead />} foot={<Pager {...pages} />}>
        {of === 'team' && (
          <div className="fx-kinds" role="group" aria-label="What you did">
            {KINDS.map(([key, label, test]) => (
              <button key={key} type="button" aria-pressed={kind === key} onClick={() => { setKind(key); pages.setPage(0) }}>{label} <b>{rows.filter(test).length}</b></button>
            ))}
          </div>
        )}
        <SortList label="History" rows={pages.shown} rowKey={keyOf} columns={of === 'team' ? TEAM_COLUMNS : PM_COLUMNS} sort={table.sort} onSort={table.onSort} empty="No sites match these filters." />
      </WorkCard>
    </div>
  )
}
