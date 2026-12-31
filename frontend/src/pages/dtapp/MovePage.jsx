import { useCallback, useMemo, useState } from 'react'
import api from '../../api/client'
import { TextField } from '../../components/work-kit/Field'
import SortList from '../../components/work-kit/SortList'
import WorkCard from '../../components/work-kit/WorkCard'
import { MAX_ASSIGN, PROCESS } from './assignProcess'
import { BASE_VALUES, PROVINCE_COLUMN, WaitCell, siteColumn, waitLabel, waitScale } from './cells'
import ContractorCard from './ContractorCard'
import DtAppPage from './DtAppPage'
import ListHead from './ListHead'
import { useDecisions } from './useDecisions'
import { BY_PROVINCE, useListView } from './useListView'
import { useLoad } from './useLoad'
import { useSla } from './useSla'
import { useTicks } from './useTicks'
import { plural } from './words'

const LONGEST_REASON = 500
const NO_ROWS = []
const SELECTS = [BY_PROVINCE]
const DESC = ['waiting']
const FIRST_SORT = { key: 'waiting', dir: -1 }
const VALUES = { ...BASE_VALUES, waiting: (row) => row.days_waiting ?? 0 }
const keyOf = (row) => row.work_item_id
const every = () => true
const MOVE_WORDS = { title: 'Move to', does: 'Move', idle: 'Tick sites in the list' }

/** The sites of one batch that its contractor still has, to give to another
 * one (UEP-114).
 * @param {{ process: 'hc' | 'dt', views?: object, batch: object, onLeave: (text?: string) => void }} props */
export default function MovePage({ process, views, batch, onLeave }) {
  const config = PROCESS[process]
  const allowed = useSla()[config.dueIn]
  const [reason, setReason] = useState('')
  const loads = useLoad(config.loads, process, { memo: `dt:assign-loads:${process}` })
  const rows = useMemo(() => batch.waiting.map((site) => ({ ...site, contractor_id: batch.contractor_id, days_waiting: batch.aging_days })), [batch])
  const isLate = useCallback((row) => allowed != null && row.days_waiting > allowed, [allowed])
  const view = useListView(rows, { selects: SELECTS, values: VALUES, desc: DESC, sort: FIRST_SORT, isLate })
  const { ticks, ticked, clear, toggle, toggleAll } = useTicks(rows, keyOf, MAX_ASSIGN, every)
  const { busy, leaving, message, decide } = useDecisions(loads.reload)

  // Only somebody who holds none of the ticked sites can get them.
  const others = useMemo(() => {
    const holders = new Set(ticked.map((row) => row.contractor_id))
    return (loads.data ?? NO_ROWS).filter((c) => !holders.has(c.contractor_id))
  }, [ticked, loads.data])
  const columns = useMemo(() => {
    const scale = waitScale(rows, (row) => row.days_waiting, () => allowed)
    return [
      siteColumn(), PROVINCE_COLUMN,
      { key: 'waiting', label: waitLabel('Held', allowed), cell: (row) => <WaitCell days={row.days_waiting} allowed={allowed} scale={scale} /> },
    ]
  }, [rows, allowed])

  const move = async (contractor) => {
    const text = `${plural(ticks.size, 'site')} moved to ${contractor.name}`
    const done = await decide({
      call: async () => {
        await api.post('/assignments/move', { process, work_item_ids: [...ticks], contractor_id: contractor.contractor_id, reason: reason.trim() })
        return { text }
      },
    })
    if (done) onLeave(text)
    return done
  }

  return (
    <DtAppPage title={config.title} views={views} filters={view.filters} load={loads} message={message}
      flag={{ count: view.lateCount, on: view.late, onToggle: view.toggleLate }}>
      <div className="wk-work">
          <WorkCard label={`Waiting sites of ${batch.code}`} head={<ListHead><button type="button" className="ik-second-button dta-paste-in" onClick={() => onLeave()}>Back to {batch.code}</button></ListHead>}>
            <SortList label={`Waiting sites of ${batch.code}`} rows={view.shown} rowKey={keyOf} columns={columns} sort={view.sort} onSort={view.onSort} leaving={leaving}
              empty="No sites match these filters." onChoose={toggle} ticks={ticks} onTick={toggle} onTickAll={() => toggleAll(view.shown)} tickName={(row) => row.site_code} />
          </WorkCard>
          <ContractorCard sites={ticked} contractors={others} dueDays={allowed} busy={busy} onAssign={move} onClear={clear} words={MOVE_WORDS} blocked={!reason.trim()}>
            <TextField label="Why" note="kept in the audit log" value={reason} onChange={setReason} maxLength={LONGEST_REASON} />
          </ContractorCard>
      </div>
    </DtAppPage>
  )
}
