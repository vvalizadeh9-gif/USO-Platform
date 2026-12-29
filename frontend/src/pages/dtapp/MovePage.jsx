import { useCallback, useMemo, useState } from 'react'
import api from '../../api/client'
import { TextField } from '../../components/work-kit/Field'
import SortList from '../../components/work-kit/SortList'
import WorkCard from '../../components/work-kit/WorkCard'
import { MAX_ASSIGN, PROCESS } from './assignProcess'
import { BASE_VALUES, Fa, PROVINCE_COLUMN, VILLAGES_COLUMN, WaitCell, siteColumn, waitLabel, waitScale } from './cells'
import ContractorCard from './ContractorCard'
import DtAppPage, { NothingHere } from './DtAppPage'
import ListHead from './ListHead'
import { useDecisions } from './useDecisions'
import { BY_PROVINCE, useListView } from './useListView'
import { useLoad } from './useLoad'
import { useSla } from './useSla'
import { useTicks } from './useTicks'
import { plural } from './words'

const LONGEST_REASON = 500
const NO_ROWS = []
const BY_CONTRACTOR = { key: 'contractor', label: 'Contractor', all: 'All contractors', of: (row) => row.contractor }
const SELECTS = [BY_CONTRACTOR, BY_PROVINCE]
const DESC = ['villages', 'waiting']
const FIRST_SORT = { key: 'waiting', dir: -1 }
const VALUES = { ...BASE_VALUES, contractor: (row) => row.contractor, waiting: (row) => row.days_waiting ?? 0 }
const CONTRACTOR_COLUMN = { key: 'contractor', label: 'Contractor', className: 'dta-c-con', cell: (row) => <Fa>{row.contractor}</Fa> }
const keyOf = (row) => row.work_item_id
const MOVE_WORDS = { title: 'Move to', does: 'Move', idle: 'Tick sites in the list' }

/** Sites that are with a contractor now, to give to another one (UEP-114).
 * @param {{ process: 'hc' | 'dt', views?: object, find?: string, late?: boolean }} props */
export default function MovePage({ process, views, find, late }) {
  const config = PROCESS[process]
  const allowed = useSla()[config.dueIn]
  const [reason, setReason] = useState('')
  const list = useLoad(() => api.get('/assignments/with-contractors', { params: { process } }).then((r) => r.data), process, { memo: `dt:move:${process}` })
  const loads = useLoad(config.loads, process, { memo: `dt:assign-loads:${process}` })
  const rows = list.data ?? NO_ROWS
  const isLate = useCallback((row) => allowed != null && row.days_waiting > allowed, [allowed])
  const view = useListView(rows, { selects: SELECTS, values: VALUES, desc: DESC, sort: FIRST_SORT, isLate, find, late })
  const { ticks, ticked, clear, toggle, toggleAll } = useTicks(rows, keyOf, MAX_ASSIGN)
  const { busy, leaving, message, decide } = useDecisions(() => Promise.all([list.reload(), loads.reload()]))

  // Only somebody who holds none of the ticked sites can get them.
  const others = useMemo(() => {
    const holders = new Set(ticked.map((row) => row.contractor_id))
    return (loads.data ?? NO_ROWS).filter((c) => !holders.has(c.contractor_id))
  }, [ticked, loads.data])
  const columns = useMemo(() => {
    const scale = waitScale(rows, (row) => row.days_waiting, () => allowed)
    return [
      siteColumn(), VILLAGES_COLUMN, PROVINCE_COLUMN, CONTRACTOR_COLUMN,
      { key: 'waiting', label: waitLabel('Held', allowed), cell: (row) => <WaitCell days={row.days_waiting} allowed={allowed} scale={scale} /> },
    ]
  }, [rows, allowed])

  const move = async (contractor) => {
    const done = await decide({
      call: async () => {
        await api.post('/assignments/move', { process, work_item_ids: [...ticks], contractor_id: contractor.contractor_id, reason: reason.trim() })
        return { text: `${plural(ticks.size, 'site')} moved to ${contractor.name}` }
      },
    })
    if (done) { clear(); setReason('') }
    return done
  }

  return (
    <DtAppPage title={config.title} views={views} filters={view.filters} load={list} message={message}
      flag={{ count: view.lateCount, on: view.late, onToggle: view.toggleLate }}>
      {rows.length === 0 ? <NothingHere title="Nothing to move">No contractor holds a site now.</NothingHere> : (
        <div className="wk-work">
          <WorkCard label="With contractors" head={<ListHead />}>
            <SortList label="With contractors" rows={view.shown} rowKey={keyOf} columns={columns} sort={view.sort} onSort={view.onSort} leaving={leaving}
              empty="No sites match these filters." onChoose={toggle} ticks={ticks} onTick={toggle} onTickAll={() => toggleAll(view.shown)} tickName={(row) => row.site_code} />
          </WorkCard>
          <ContractorCard sites={ticked} contractors={others} dueDays={allowed} busy={busy} onAssign={move} onClear={clear} words={MOVE_WORDS} blocked={!reason.trim()}>
            <TextField label="Why" note="kept in the audit log" value={reason} onChange={setReason} maxLength={LONGEST_REASON} />
          </ContractorCard>
        </div>
      )}
    </DtAppPage>
  )
}
