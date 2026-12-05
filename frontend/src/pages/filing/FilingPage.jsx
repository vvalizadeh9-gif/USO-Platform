// Acceptance › ICT filing / CRA filing (UEP-32 §2): one authority, from the
// route. A status card and the village list on the left, the always-open
// filling panel on the right. Every state, bucket and count is the server's
// (GET /acceptance/inbox?view=villages); the page filters, words and sends.
// UEP-41: a History tab (?view=history) lists every filing round, read-only.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import Icon from '../../components/Icon'
import PageFrame from '../../components/PageFrame'
import { ConfirmDialog, Tabs } from '../../components/ui'
import { useToast } from '../../context/ToastContext'
import { formatNumber } from '../../lib/numbers'
import { useHomeData } from '../../shell/HomeData'
import { usePageCrumb } from '../../shell/crumbs'
import * as api from './api'
import FilingHistory from './FilingHistory'
import FillingPanel from './FillingPanel'
import StatusCard from './StatusCard'
import VillageList from './VillageList'
import { isTyping } from './filingModel'
import { VIEW_HISTORY, monthKeyOf } from './historyModel'
import { RETURNED, afterSave, bucketGroups, filterRows, stepRow } from './panelModel'
import '../../styles/filing.css'

const LEAVE_MS = 200
const message = (err) => err?.response?.data?.detail?.message || 'Could not load'

function useDebounced(value, ms) {
  const [out, setOut] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setOut(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return out
}

/** The villages of one authority, reloadable; the last request wins. */
function useVillages(authority, q, contractorId) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const seq = useRef(0)
  const load = useCallback(() => {
    const mine = ++seq.current
    setState((s) => ({ ...s, loading: true, error: null }))
    return api.fetchVillages({ authority, q: q || undefined, contractor_id: contractorId || undefined })
      .then((data) => { if (mine === seq.current) setState({ data, error: null, loading: false }) })
      .catch((err) => { if (mine === seq.current) setState((s) => ({ ...s, error: message(err), loading: false })) })
  }, [authority, q, contractorId])
  useEffect(() => { load() }, [load])
  return [state, load]
}

/** History's count for the tab while To fill is open: this month, no filter. */
function useHistoryCount(authority, enabled) {
  const [n, setN] = useState(null)
  useEffect(() => {
    if (!enabled) return undefined
    let live = true
    api.fetchFilings({ authority, month: monthKeyOf(new Date()) })
      .then((d) => { if (live) setN(d.total) })
      .catch(() => {})
    return () => { live = false }
  }, [authority, enabled])
  return n
}

function useCategories() {
  const [categories, setCategories] = useState([])
  useEffect(() => { api.fetchCategories().then(setCategories).catch(() => setCategories([])) }, [])
  return categories
}

export default function FilingPage({ authority }) {
  usePageCrumb(`${authority} filing`)
  const toast = useToast()
  const home = useHomeData()
  const [params, setParams] = useSearchParams()
  const history = params.get('view') === VIEW_HISTORY
  const [historyTotal, setHistoryTotal] = useState(null)
  const historyCount = useHistoryCount(authority, !history)
  const bucket = params.get('bucket') || null
  const contractorId = params.get('contractor') || null
  const [query, setQuery] = useState(params.get('q') || '')
  const q = useDebounced(query, 250)
  const [leavingId, setLeavingId] = useState(null)
  const [leaveTo, setLeaveTo] = useState(null)
  const panel = useRef(null)
  const categories = useCategories()

  const setParam = useCallback((patch, { push = false } = {}) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === '') next.delete(k)
        else next.set(k, String(v))
      }
      return next
    }, { replace: !push })
  }, [setParams])
  // The tab is a history entry of its own, so back and forward move between them.
  const setView = useCallback((view) => setParams(view === VIEW_HISTORY ? { view } : {}), [setParams])

  const [state, reload] = useVillages(authority, q, contractorId)
  const data = state.data
  const isContractor = data?.can?.lands_directly === false
  const showContractor = Boolean(data?.can?.change_basket)
  const groups = useMemo(() => bucketGroups(isContractor, authority, data?.buckets), [isContractor, authority, data])
  const total = useMemo(() => Object.values(data?.buckets || {}).reduce((a, b) => a + b, 0), [data])
  const rows = useMemo(() => filterRows(data?.rows || [], bucket), [data, bucket])
  const wanted = Number(params.get('village')) || null
  const selected = rows.find((r) => r.village_id === wanted) || rows[0] || null
  const position = selected ? rows.indexOf(selected) + 1 : 0

  // UEP-35: moving to another village never silently drops typed work.
  const go = useCallback((id) => setParam({ village: id }), [setParam])
  const select = useCallback((id) => {
    if (id === selected?.village_id) return
    if (panel.current?.isDirty()) setLeaveTo(id)
    else go(id)
  }, [go, selected])
  const step = useCallback((delta) => {
    const id = stepRow(rows, selected?.village_id, delta)
    if (id) select(id)
  }, [rows, selected, select])

  useEffect(() => {
    const onLeave = (e) => { if (panel.current?.isDirty()) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', onLeave)
    return () => window.removeEventListener('beforeunload', onLeave)
  }, [])

  const onSave = useCallback(async (body, { commentOnly }) => {
    const out = await api.saveUpdate(body)
    const name = selected.village_name || selected.village_code
    const sent = out.in_validation?.length > 0
    toast.success(`${name} · ${sent ? `sent to ${authority} validation` : commentOnly ? 'comment saved' : `${authority} submitted`}`)
    const following = afterSave(rows, selected.village_id)
    if (!commentOnly) {
      setLeavingId(selected.village_id)
      await new Promise((resolve) => { setTimeout(resolve, LEAVE_MS) })
      setLeavingId(null)
    }
    await reload()
    home?.reload?.()
    if (!commentOnly && following) go(following)
  }, [selected, rows, toast, authority, reload, home, go])

  // ↑ / ↓ move · Ctrl Enter saves
  useEffect(() => {
    if (history) return undefined
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault()
        panel.current?.save()
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        step(e.key === 'ArrowDown' ? 1 : -1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, history])

  // Home's "Returned" row opens ICT first (UEP-40): with none returned on
  // ICT, go on to CRA's.
  const navigate = useNavigate()
  const noneReturnedHere = bucket === RETURNED && authority === 'ICT' && data && !state.loading && rows.length === 0
  useEffect(() => {
    if (noneReturnedHere) navigate('/filing/cra?bucket=returned', { replace: true })
  }, [noneReturnedHere, navigate])

  const narrowed = bucket || q
  const tabs = [
    { key: 'fill', label: 'To fill', count: data ? total : 0 },
    { key: VIEW_HISTORY, label: 'History', count: (history ? historyTotal : historyCount) || 0 },
  ]
  return (
    <PageFrame
      className="fr-page"
      bar={(
        <>
          <div className="fr-title-row">
            <h1 className="fr-h1">{authority} filing</h1>
            <Link to={`/filing/${authority.toLowerCase()}/letter`} className="fr-btn">
              <Icon name="document" size={16} />Fill by letter
            </Link>
          </div>
          <Tabs tabs={tabs} value={history ? VIEW_HISTORY : 'fill'} onChange={setView}
            label={`${authority} filing`} className="fr-tabs" panelId="fr-view" />
        </>
      )}
    >
      {history ? (
        <div id="fr-view" role="tabpanel" aria-labelledby={`fr-view-tab-${VIEW_HISTORY}`} className="fr-view">
          <FilingHistory authority={authority} params={params} setParam={setParam} onTotal={setHistoryTotal} />
        </div>
      ) : (
        <div id="fr-view" role="tabpanel" aria-labelledby="fr-view-tab-fill" className="fr-view">
          <div className="fr-grid">
            <div className="fr-left">
              <StatusCard groups={groups} total={total} bucket={bucket} onBucket={(b) => setParam({ bucket: b, village: null })} />
              <VillageList
                rows={rows}
                loading={state.loading}
                error={state.error}
                onRetry={reload}
                selectedId={selected?.village_id}
                leavingId={leavingId}
                onSelect={select}
                query={query}
                onQuery={(v) => { setQuery(v); setParam({ q: v || null, village: null }) }}
                showContractor={showContractor}
                contractors={data?.contractors || []}
                contractorId={contractorId}
                onContractor={(id) => setParam({ contractor: id, village: null })}
                countLabel={narrowed && data ? `${formatNumber(rows.length)} villages` : null}
              />
            </div>
            {selected ? (
              <FillingPanel
                key={selected.village_id}
                ref={panel}
                authority={authority}
                row={selected}
                position={position}
                total={rows.length}
                categories={categories}
                can={data?.can}
                isContractor={isContractor}
                onStep={step}
                onSave={onSave}
              />
            ) : (
              <section className="fr-card fr-panel is-empty" aria-label="Filling panel" />
            )}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={leaveTo != null}
        title="Leave this village?"
        message={`What you entered for ${selected?.village_name || selected?.village_code || 'this village'} is not saved yet.`}
        confirmLabel="Discard and leave"
        danger
        onCancel={() => setLeaveTo(null)}
        onConfirm={() => { const id = leaveTo; setLeaveTo(null); go(id) }}
      />
    </PageFrame>
  )
}
