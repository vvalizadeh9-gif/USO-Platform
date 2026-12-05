import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../api/client'
import PageFrame from '../components/PageFrame'
import ProvinceFilter from '../components/ProvinceFilter'
import SiteHistoryDrawer from '../components/SiteHistoryDrawer'
import { SearchBox, SkeletonRows, StepError } from '../components/work/parts'
import { useToast } from '../context/ToastContext'
import { detailMessage } from '../lib/apiError'
import { submitDriveTest } from '../lib/driveTestSubmit'
import { formatNumber } from '../lib/numbers'
import { byDue } from './mydrivetests/model'
import { SentPanel, SiteTable, ToDoPanel } from './mydrivetests/parts'
import '../styles/work.css'
import '../styles/explorer.css'
import '../styles/my-drive-tests.css'

const TABS = [
  { key: 'todo', label: 'To do', empty: 'No sites waiting for a drive test.' },
  { key: 'submitted', label: 'Submitted', empty: 'Nothing waiting for approval.' },
]

// The row states a link may narrow To do to, by the label the filter shows.
const STATUS_FILTERS = {
  with_contractor: 'sites still to drive test',
  sent_back: 'drive tests returned to redo',
}

/** On a phone the panel covers the list, so it opens only when asked for. */
const panelCoversList = () => Boolean(window.matchMedia?.('(max-width: 900px)').matches)

/**
 * One place for a contractor to work drive tests (UEP-34): the sites on the
 * left, the chosen one on the right, where the only thing to enter is the
 * drive-test date.
 *
 * To do mirrors the PM/Coordinator's own dt_in_progress queue, narrowed to
 * this company (see hc_queues.contractor_dt_todo on the backend); Submitted
 * is locked, because every row there is waiting on a reviewer.
 */
export default function MyDriveTests() {
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const [tab, setTab] = useState(searchParams.get('tab') === 'submitted' ? 'submitted' : 'todo')
  // { tab, rows } | { tab, failed } | null while loading.
  const [list, setList] = useState(null)
  const [counts, setCounts] = useState({})
  // undefined: the first row; null: the panel was closed. `?item=` (a
  // notification, UEP-41) opens on that site.
  const [chosenId, setChosenId] = useState(
    () => Number(searchParams.get('item')) || (panelCoversList() ? null : undefined),
  )
  // The drive test just sent: its row has left To do, its panel stays.
  const [justSent, setJustSent] = useState(null)
  const [history, setHistory] = useState({ id: null, code: null })
  const [query, setQuery] = useState('')
  const [provinceSel, setProvinceSel] = useState(() => new Set())
  // The Action Center's two drive-test tickets open this tab narrowed to one
  // kind of row (?status=with_contractor or sent_back), so the list a ticket
  // opens holds exactly the rows it counted.
  const statusFilter = STATUS_FILTERS[searchParams.get('status')] ? searchParams.get('status') : null

  const loadCounts = useCallback(() => {
    api.get('/drive-tests/my/counts').then((r) => setCounts(r.data)).catch(() => {})
  }, [])

  const loadRows = useCallback((forTab) => {
    api
      .get('/drive-tests/my/queue', { params: { tab: forTab } })
      .then((r) => setList({ tab: forTab, rows: r.data }))
      .catch(() => setList({ tab: forTab, failed: true }))
  }, [])

  useEffect(loadCounts, [loadCounts])
  useEffect(() => { loadRows(tab) }, [tab, loadRows])

  // The other tab's rows are never shown, even for the render in between.
  const rows = list?.tab === tab ? list.rows ?? null : null
  const failed = list?.tab === tab && Boolean(list.failed)

  function setParams(change) {
    const params = new URLSearchParams(searchParams)
    change(params)
    setSearchParams(params, { replace: true })
  }

  function selectTab(next) {
    if (next === tab) return
    setTab(next)
    setChosenId(panelCoversList() ? null : undefined)
    setJustSent(null)
    setQuery('')
    setProvinceSel(new Set())
    setParams((params) => {
      params.set('tab', next)
      params.delete('status')
    })
  }

  function select(id) {
    setChosenId(id)
    if (id !== justSent?.work_item_id) setJustSent(null)
  }

  const closePanel = () => {
    setChosenId(null)
    setJustSent(null)
  }

  const provinceOptions = useMemo(
    () => [...new Set((rows || []).map((r) => r.province).filter(Boolean))].sort(),
    [rows],
  )

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matching = (rows || []).filter((r) => {
      if (statusFilter && tab === 'todo' && r.status !== statusFilter) return false
      if (provinceSel.size && !provinceSel.has(r.province)) return false
      return !q || (r.site_code || '').toLowerCase().includes(q)
    })
    return tab === 'todo' ? byDue(matching) : matching
  }, [rows, query, provinceSel, statusFilter, tab])

  function toggleProvince(p) {
    setProvinceSel((s) => {
      const next = new Set(s)
      next.has(p) ? next.delete(p) : next.add(p)
      return next
    })
  }

  const reload = () => {
    loadRows(tab)
    loadCounts()
  }

  // Errors go back to the form, which shows them under the date.
  async function send(row, payload) {
    await submitDriveTest(row.work_item_id, payload)
    setJustSent({ ...row, execution_date: payload.execution_date, submitted_at: new Date().toISOString() })
    setChosenId(row.work_item_id)
    reload()
  }

  async function giveBack(row, payload) {
    try {
      await api.post(`/work-items/${row.work_item_id}/return-to-coordinator`, payload)
      toast.success('Site returned to coordinator')
      closePanel()
      reload()
    } catch (err) {
      toast.error('Action failed', detailMessage(err, 'Please try again.'))
    }
  }

  const selectedId = chosenId === undefined ? shown[0]?.work_item_id : chosenId
  const selected = (rows || []).find((r) => r.work_item_id === selectedId) || null
  const sent = justSent && justSent.work_item_id === selectedId ? justSent : null
  const panelRow = sent || selected
  const openHistory = () => setHistory({ id: panelRow.work_item_id, code: panelRow.site_code })

  return (
    <PageFrame className="mdt-frame">
      <div className="uw-page mdt-page">
        <div className="mdt-main">
          <div className="uw-heading"><h1>Drive tests</h1></div>
          <div className="mdt-bar">
            <div className="mdt-tabs" role="tablist" aria-label="Drive test lists">
              {TABS.map((t) => (
                <button
                  key={t.key} type="button" role="tab" className="mdt-tab"
                  aria-selected={tab === t.key} onClick={() => selectTab(t.key)}
                >
                  {t.label}
                  {counts[t.key] > 0 && <span className="mdt-tab-count uw-num">{formatNumber(counts[t.key])}</span>}
                </button>
              ))}
            </div>
            {rows?.length > 0 && (
              <div className="mdt-tools">
                <SearchBox value={query} onChange={setQuery} />
                <ProvinceFilter
                  options={provinceOptions}
                  selected={provinceSel}
                  onToggle={toggleProvince}
                  onClear={() => setProvinceSel(new Set())}
                />
              </div>
            )}
          </div>
          {statusFilter && tab === 'todo' && (
            <p className="mdt-filter">
              Showing {STATUS_FILTERS[statusFilter]} only
              <button type="button" className="uw-btn uw-btn-sm" onClick={() => setParams((p) => p.delete('status'))}>
                Show all
              </button>
            </p>
          )}

          <section className="uw-card mdt-list" aria-busy={(!rows && !failed) || undefined}>
            <div className="uw-card-body">
              {failed ? (
                <StepError stepName="your sites" onRetry={() => { setList(null); loadRows(tab) }} />
              ) : !rows ? (
                <table className="uw-table" aria-label="Loading your sites"><SkeletonRows columns={5} rows={5} /></table>
              ) : shown.length === 0 ? (
                <p className="mdt-empty">{rows.length ? 'No sites match.' : TABS.find((t) => t.key === tab).empty}</p>
              ) : (
                <SiteTable tab={tab} rows={shown} selectedId={selectedId} onSelect={select} />
              )}
            </div>
          </section>
        </div>

        <aside
          className={`mdt-panel ${panelRow ? 'is-open' : ''}`.trim()}
          aria-label={panelRow ? `Drive test for ${panelRow.site_code}` : 'Drive test'}
        >
          {!panelRow ? (
            <p className="mdt-empty">Select a site.</p>
          ) : sent || tab === 'submitted' ? (
            <SentPanel row={panelRow} justSent={Boolean(sent)} onClose={closePanel} onHistory={openHistory} />
          ) : (
            <ToDoPanel
              key={panelRow.work_item_id}
              row={panelRow}
              onClose={closePanel}
              onHistory={openHistory}
              onSubmit={(payload) => send(panelRow, payload)}
              onReturn={(payload) => giveBack(panelRow, payload)}
            />
          )}
        </aside>
      </div>

      <SiteHistoryDrawer
        workItemId={history.id}
        siteCode={history.code}
        onClose={() => setHistory({ id: null, code: null })}
      />
    </PageFrame>
  )
}
