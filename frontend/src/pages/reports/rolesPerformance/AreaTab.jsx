// Area (PM, Viewer) and My area (everyone else): the Execution & Acceptance
// Overview. Where the scope stands today on Drive Test, ICT, CRA and Full
// acceptance, and the same for every member of one breakdown.
//
// Every figure is over the same eligible (on-air) villages, so for every
// stage approved + pending = eligible -- the "Pending formulas" disclosure
// spells that out. No national benchmark. One screen: only the list scrolls.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { SegmentedControl } from '../../../components/ui'
import Icon from '../../../components/Icon'
import Select from '../../../components/Select'
import { useToast } from '../../../context/ToastContext'
import { useAuth } from '../../../context/AuthContext'
import DateText from '../../../components/DateText'
import { saveBlob } from '../../../lib/download'
import PerfHeader from './PerfHeader'
import ScopePicker from './ScopePicker'
import AreaKpis from './AreaKpis'
import AreaList from './AreaList'
import AreaDrawer from './AreaDrawer'
import AreaPalette from './AreaPalette'
import ExportMenu from './ExportMenu'
import { Formulas } from './AreaParts'
import { useAreaTables, useExport, useRpData } from './hooks'
import { Num, RpCard } from './parts'
import { BREAKDOWNS, fmtCount, scopeParams, scopeValue } from './model'
import {
  DEFAULT_SORT, SORTS, csvBlob, csvName, datasetCsv, decorate, toCsv, visibleRows,
} from './areaModel'
import './area.css'

export default function AreaTab({ scope, onScope, search }) {
  const toast = useToast()
  const { user } = useAuth()
  const own = user?.role?.name === 'Contractor'
  const [breakdown, setBreakdown] = useState(null)
  const [focus, setFocus] = useState(null)
  const [lagging, setLagging] = useState(false)
  const [sort, setSort] = useState(DEFAULT_SORT)
  const [filter, setFilter] = useState('')
  const [formulas, setFormulas] = useState(false)
  const [palette, setPalette] = useState(false)
  const [opened, setOpened] = useState(null)

  // A new scope starts on its own default breakdown (its kind is not offered).
  const scopeKey = scopeValue(scope)
  useEffect(() => setBreakdown(null), [scopeKey])
  const scopeQuery = useMemo(() => scopeParams(scope), [scope])
  const query = { ...scopeQuery, ...(breakdown ? { breakdown } : {}) }
  const { data, error, loading, retry } = useRpData('/kpi/area', query)
  const onExportError = useCallback((message) => toast.error('Export failed', message), [toast])
  const excel = useExport('/kpi/area.xlsx', query, 'UEP-roles-area.xlsx', onExportError)
  const tables = useAreaTables(scopeQuery, data?.breakdowns)

  const rows = useMemo(() => (data?.stages ? decorate(data.rows, data.stages) : []), [data])
  const shown = useMemo(() => visibleRows(rows, { query: filter, lagging, sort }),
    [rows, filter, lagging, sort])
  const current = data?.breakdown
  const noun = current ? BREAKDOWNS[current].one : 'entity'

  const decorated = (list) => (list ?? []).map(({ breakdown: b, payload }) => ({
    breakdown: b, rows: decorate(payload.rows, payload.stages),
  }))
  const openPalette = () => {
    setPalette(true)
    tables.load().catch(() => {})
  }
  const exportView = () =>
    saveBlob(csvBlob(toCsv(shown, current)), csvName(scope?.key, BREAKDOWNS[current]?.label))
  const exportAll = async () => {
    try {
      const all = decorated(await tables.load())
      saveBlob(csvBlob(datasetCsv(all)), csvName(scope?.key, 'full dataset'))
    } catch {
      toast.error('Export failed', 'Could not load every breakdown.')
    }
  }
  const exportEntity = (row) => saveBlob(csvBlob(toCsv([row], current)), csvName(row.name))

  return (
    <>
      <PerfHeader
        tab="area"
        title={<ScopePicker scope={scope} onChange={onScope} />}
        chip={data?.scope?.chip}
        subtitle={data ? <Baseline data={data} own={own} /> : 'Today'}
        search={search}
        controls={(
          <>
            <button type="button" className="rp-button" aria-expanded={formulas}
              onClick={() => setFormulas((v) => !v)}>
              <Icon name="information" size={16} />Pending formulas
            </button>
            <button type="button" className="rp-button" onClick={openPalette} disabled={!data}>
              <Icon name="search--locate" size={16} />Jump to
            </button>
            <ExportMenu busy={excel.busy} items={[
              { key: 'view', label: 'CSV: current filtered view', run: exportView },
              { key: 'all', label: 'CSV: full dataset', run: exportAll },
              { key: 'xlsx', label: 'Excel workbook', run: excel.run },
            ]} />
          </>
        )}
      />
      <div className="rp-body ar-body">
        {!data?.stages ? (
          <RpCard className="ar-loading" label="Execution and acceptance" loading={loading}
            error={error} onRetry={retry} />
        ) : (
          <>
            {formulas && <Formulas stages={data.stages} />}
            <AreaKpis stages={data.stages} focus={focus} onFocus={setFocus} />
            <div className="ar-toolbar">
              <SegmentedControl
                className="ar-dims"
                options={data.breakdowns.map((key) => ({ key, label: BREAKDOWNS[key].label }))}
                value={current}
                onChange={setBreakdown}
                label="Breakdown"
              />
              <div className="ar-tools">
                {focus && (
                  <button type="button" className="rp-button" onClick={() => setFocus(null)}>
                    <Icon name="close" size={16} />Clear focus
                  </button>
                )}
                <button type="button" className="rp-button ar-toggle" aria-pressed={lagging}
                  onClick={() => setLagging((v) => !v)}>
                  <Icon name="warning--alt" size={16} />Lagging only
                </button>
                <Select className="ar-sort" aria-label="Sort" value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  options={SORTS.map((s) => ({ value: s.key, label: s.label }))} />
                <input className="ar-input" type="search" placeholder={`Filter ${BREAKDOWNS[current].many}`}
                  aria-label="Quick filter" value={filter} onChange={(e) => setFilter(e.target.value)} />
              </div>
            </div>
            <AreaList rows={shown} focus={focus} noun={noun} onOpen={setOpened}
              empty={lagging || filter ? 'Nothing matches these filters.' : 'Nothing to show yet.'} />
          </>
        )}
      </div>
      <AreaDrawer row={opened} breakdown={current} onClose={() => setOpened(null)}
        onExport={exportEntity} />
      <AreaPalette
        open={palette}
        tables={decorated(tables.tables)}
        loading={tables.loading}
        error={tables.error}
        onClose={() => setPalette(false)}
        onPick={(b, row) => {
          setPalette(false)
          setBreakdown(b)
          setOpened(row)
        }}
      />
    </>
  )
}

/** "6,291 total villages · 4,864 on-air eligible · Last CPM import 4 Dec 2026". */
function Baseline({ data, own }) {
  return (
    <>
      <Num>{fmtCount(data.totals.villages)}</Num> {own ? 'assigned' : 'total'} villages
      {' · '}<Num>{fmtCount(data.stages.eligible)}</Num> on-air eligible
      {' · '}Last CPM import {data.as_of ? <DateText value={data.as_of} /> : 'not yet run'}
    </>
  )
}
