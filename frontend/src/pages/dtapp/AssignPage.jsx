import { useCallback, useMemo } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import SortList from '../../components/work-kit/SortList'
import WorkCard from '../../components/work-kit/WorkCard'
import { typeLabel } from '../explorer/listModel'
import { MAX_ASSIGN, PROCESS, mayAssign } from './assignProcess'
import { BASE_VALUES, Chip, Fa, PROVINCE_COLUMN, RoundChip, VILLAGES_COLUMN, WaitCell, siteColumn, waitLabel, waitScale } from './cells'
import ContractorCard from './ContractorCard'
import DtAppPage, { NothingHere } from './DtAppPage'
import ListHead from './ListHead'
import { useDecisions } from './useDecisions'
import { listExport, useExport } from './useExport'
import { BY_PROVINCE, useListView } from './useListView'
import { useLoad } from './useLoad'
import { useAuth } from '../../context/AuthContext'
import ProgressCard from './ProgressCard'
import { useSla } from './useSla'
import { useTicks } from './useTicks'
import { plural } from './words'

const NO_ROWS = []
const SELECTS = [BY_PROVINCE]
const DESC = ['villages', 'waiting']
const FIRST_SORT = { key: 'waiting', dir: -1 }
const VALUES = { ...BASE_VALUES, waiting: (row) => row.days_waiting ?? 0, type: (row) => typeLabel(row.site_type) || '', checked: (row) => row.hc_contractor || '' }
const keyOf = (row) => row.work_item_id

const NEW_PO = 'The completely new villages need a new PO.'
const NO_PO = 'No new PO if the same contractor tests it again.'

/** The words after a site's code, and the column that tells who: per process. */
const OWN_COLUMNS = {
  hc: {
    chip: (row) => <RoundChip site={row} round={row.hc_state === 'Ready for re-check' ? Math.max(2, row.round_no || 2) : row.round_no} />,
    column: { key: 'type', label: 'Site type', className: 'dta-c-con', cell: (row) => typeLabel(row.site_type) || '' },
  },
  dt: {
    chip: (row) => (
      <>
        {row.returned_reason && <Chip title={row.returned_reason}>Returned</Chip>}
        {row.repeat_test && <Chip title={`CPM added villages after the first test. ${row.needs_po ? NEW_PO : NO_PO}`}>Repeat{row.needs_po ? ', new PO' : ''}</Chip>}
      </>
    ),
    column: { key: 'checked', label: 'Checked by', className: 'dta-c-con', cell: (row) => <Fa>{row.hc_contractor}</Fa> },
  },
}

/** Assign health checks, and assign drive tests: tick sites at the left,
 * choose who gets them at the right (UEP-83). @param {{ process: 'hc' | 'dt', views?: object, find?: string, late?: boolean }} props */
export default function AssignPage({ process, views, find, late }) {
  const config = PROCESS[process]
  const readOnly = !mayAssign(useAuth().user, process)
  const sla = useSla()
  const allowed = sla[config.waits]
  const list = useLoad(config.list, process, { memo: `dt:assign:${process}` })
  const loads = useLoad(config.loads, process, { memo: `dt:assign-loads:${process}` })
  const rows = list.data ?? NO_ROWS
  const isLate = useCallback((row) => allowed != null && row.days_waiting > allowed, [allowed])
  const view = useListView(rows, { selects: SELECTS, values: VALUES, desc: DESC, sort: FIRST_SORT, isLate, find, late })
  const { ticks, ticked, clear, toggle, toggleAll } = useTicks(rows, keyOf, MAX_ASSIGN)
  const { busy, leaving, message, decide } = useDecisions(() => Promise.all([list.reload(), loads.reload()]))
  const { onExport, exporting } = useExport(() => listExport(config.exportKey, view.shown))

  const columns = useMemo(() => {
    const scale = waitScale(rows, (row) => row.days_waiting, () => allowed)
    const own = OWN_COLUMNS[process]
    return [
      siteColumn(own.chip), VILLAGES_COLUMN, PROVINCE_COLUMN, own.column,
      { key: 'waiting', label: waitLabel('Waiting', allowed), cell: (row) => <WaitCell days={row.days_waiting} allowed={allowed} scale={scale} /> },
    ]
  }, [rows, allowed, process])

  const assign = (contractor) => decide({
    keys: [...ticks],
    call: async () => {
      const undoUrl = await config.send([...ticks], contractor)
      return { text: `${plural(ticked.length, 'site')} assigned to ${contractor.name}`, undoUrl }
    },
  })

  return (
    <DtAppPage title={config.title} views={views} filters={view.filters} load={list} message={message} onExport={onExport} exporting={exporting} exportOff={!view.shown.length}
      flag={{ count: view.lateCount, on: view.late, onToggle: view.toggleLate }}>
      {rows.length === 0 ? <NothingHere title="Nothing to assign" /> : (
        <div className="wk-work">
          <WorkCard label={config.title} head={<ListHead action={!readOnly && views && <button type="button" className="ik-second-button dta-beside" onClick={() => views.onChange('paste')}><Glyph name="copy" size={16} />Paste a list</button>} />}>
            <SortList label={config.title} rows={view.shown} rowKey={keyOf} columns={columns} sort={view.sort} onSort={view.onSort} leaving={leaving}
              empty="No sites match these filters." onChoose={readOnly ? undefined : toggle} ticks={readOnly ? undefined : ticks}
              onTick={toggle} onTickAll={() => toggleAll(view.shown)} tickName={(row) => row.site_code} />
          </WorkCard>
          {readOnly ? <ProgressCard process={process} contractors={loads.data ?? NO_ROWS} /> : <ContractorCard sites={ticked} contractors={loads.data ?? NO_ROWS} dueDays={sla[config.dueIn]} busy={busy} onAssign={assign} onClear={clear} />}
        </div>
      )}
    </DtAppPage>
  )
}
