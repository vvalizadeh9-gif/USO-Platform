import { useMemo } from 'react'
import SortList from '../../../components/work-kit/SortList'
import WorkCard from '../../../components/work-kit/WorkCard'
import { PROVINCE_COLUMN, siteColumn } from '../cells'
import { BY_PROVINCE, useListView } from '../useListView'
import { NothingHere } from '../DtAppPage'
import { shortDay } from '../words'
import * as api from './api'
import SubmissionsView from './SubmissionsView'
import ListHead from '../ListHead'
import { useSubmissions, useViewReload } from './submissionsContext'
import { StateMark, VILLAGE_COLUMN, VILLAGE_ID_COLUMN, VILLAGE_VALUES, withVillage } from './VillageCells'

const STATES = {
  no_ssv: { tone: 'bad', icon: 'warning', label: 'No report in UEP' },
  counted: { tone: '', icon: 'tick', label: 'Counted as sent' },
  mismatch: { tone: 'bad', icon: 'warning', label: 'In Mojri, not drive-tested' },
}
const SELECTS = [{ key: 'state', label: 'State', all: 'All states', of: (row) => row.state, name: (state) => STATES[state].label }, BY_PROVINCE]
const VALUES = { ...VILLAGE_VALUES, done: (row) => row.dt_date || '', state: (row) => Object.keys(STATES).indexOf(row.state) }
const FIRST_SORT = { key: 'state', dir: 1 }
const NO_DATA = { rows: [], mismatch: [] }
const keyOf = (row) => row.village_id

/** Both lists of the server in one: a word says why a village is here. */
const rowsOf = ({ rows, mismatch }) => withVillage([
  ...rows.map((row) => ({ ...row, state: row.counted ? 'counted' : 'no_ssv' })),
  ...mismatch.map((row) => ({ ...row, state: 'mismatch' })),
])

/**
 * Villages that cannot enter a batch: CPM says their drive test is done, but
 * UEP has no SSV report; Mojri already counts some as sent; and Mojri lists
 * some that are not DT done (UEP-62).
 */
export default function NoSsvView({ list, find, flag }) {
  const { decisions, canAct } = useSubmissions()
  const { decide } = decisions
  useViewReload(list.reload)
  const rows = useMemo(() => rowsOf(list.data ?? NO_DATA), [list.data])
  const table = useListView(rows, { selects: SELECTS, values: VALUES, desc: ['done'], sort: FIRST_SORT, find })
  const columns = useMemo(() => {
    const sendAfterAll = (row) => decide({
      call: async () => {
        await api.sendAfterAll([row.village_id])
        return { text: `Village ${row.village_code} is no longer counted as sent` }
      },
    })
    return [
      siteColumn(), VILLAGE_ID_COLUMN, VILLAGE_COLUMN, PROVINCE_COLUMN,
      { key: 'done', label: 'Drive-tested', className: 'dta-c-date', cell: (row) => (row.dt_date ? shortDay(row.dt_date) : '') },
      { key: 'state', label: 'State', cell: (row) => (
        <span className="dta-with-link">
          <StateMark state={STATES[row.state]} />
          {canAct && row.state === 'counted' && <button type="button" className="wk-link" aria-label={`Send village ${row.village_code} to ICT after all`} onClick={() => sendAfterAll(row)}>Send to ICT after all</button>}
        </span>
      ) },
    ]
  }, [decide, canAct])
  return (
    <SubmissionsView filters={table.filters} load={list} flag={flag}>
      {rows.length === 0 ? <NothingHere title="Nothing here" /> : (
        <div className="wk-work dta-one">
          <WorkCard label="Drive-tested in CPM, no SSV" head={<><ListHead /><p className="dta-hint">The drive test of these villages is done in CPM, but they cannot go in a batch yet. When there is no report in UEP, the contractor must upload it.</p></>}>
            <SortList label="Drive-tested in CPM, no SSV" rows={table.shown} rowKey={keyOf} columns={columns} sort={table.sort} onSort={table.onSort} empty="No villages match these filters." />
          </WorkCard>
        </div>
      )}
    </SubmissionsView>
  )
}
