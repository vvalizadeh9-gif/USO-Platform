import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../../api/client'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import { useFileExport } from '../../components/insights-kit/useFileExport'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { FEATURE, can } from '../../lib/access'
import BulkBar from './BulkBar'
import CorrectPanel from './correct/CorrectPanel'
import { mayCorrect, plural } from './explorerModel'
import ListFilters from './ListFilters'
import { apiParams, countText, isFiltered, listParams, listSearch, nextSort, readListState, recallList, rememberList } from './listModel'
import SiteTable from './SiteTable'
import TitleRow from './TitleRow'
import useSiteList from './useSiteList'

/** As long as the rows take to arrive one after the other. */
const ARRIVE_MS = 1400

/** The old links' ?province_id= and ?contractor_id= as filters. */
function useLegacyLinks(params, setParams) {
  useEffect(() => {
    const province = params.get('province_id')
    const contractor = params.get('contractor_id')
    if (!province && !contractor) return
    const next = new URLSearchParams(params)
    next.delete('province_id')
    next.delete('contractor_id')
    if (province) next.set('province', province)
    if (contractor) next.set('dt_contractor', contractor)
    setParams(next, { replace: true })
  }, [params, setParams])
}

/** The count of every site the person can see, whatever the view. */
function useAllTotal(list, filtered) {
  const [all, setAll] = useState(null)
  useEffect(() => {
    if (!filtered && list.status === 'ready') setAll(list.total)
  }, [filtered, list.status, list.total])
  useEffect(() => {
    if (!filtered || all != null) return
    api.get('/explorer/sites', { params: { limit: 1 } }).then(({ data }) => setAll(data.total)).catch(() => {})
  }, [filtered, all])
  return all
}

/** The first rows arrive one by one, once. A filter, a new page or coming
 * back does not play it again. */
function useArrival(list) {
  const [arriving, setArriving] = useState(!list.restored)
  const ready = list.status === 'ready'
  useEffect(() => {
    if (!ready) return undefined
    const timer = setTimeout(() => setArriving(false), ARRIVE_MS)
    return () => clearTimeout(timer)
  }, [ready])
  return arriving
}

/** Keeps the loaded pages and the scroll offset on the way out, and puts them
 * back when this same view is restored. Returns the table's onScroll. */
function useScrollMemory(scrollRef, list, search) {
  const latest = useRef({ list, search })
  latest.current = { list, search }
  const top = useRef(0)
  const kept = useRef(recallList(search))
  useLayoutEffect(() => {
    const restore = kept.current
    kept.current = null
    if (!restore || !scrollRef.current) return
    scrollRef.current.scrollTop = restore.scrollTop
    top.current = restore.scrollTop
    scrollRef.current.querySelector(`[data-site="${restore.opened}"]`)?.focus({ preventScroll: true })
  }, [scrollRef])
  useEffect(() => () => {
    const { list: l, search: s } = latest.current
    if (l.status === 'ready') rememberList(s, { items: l.items, total: l.total, nextCursor: l.nextCursor, scrollTop: top.current })
  }, [])
  return useCallback((e) => { top.current = e.currentTarget.scrollTop }, [])
}

/** The villages of a row, read when it is first opened. One row at a time. */
function useVillages(viewKey) {
  const [expanded, setExpanded] = useState(null)
  const [villages, setVillages] = useState({})
  const known = useRef(villages)
  known.current = villages
  useEffect(() => setExpanded(null), [viewKey])
  const toggle = useCallback((id) => {
    setExpanded((open) => (open === id ? null : id))
    if (['ready', 'loading'].includes(known.current[id]?.status)) return
    const keep = (value) => setVillages((v) => ({ ...v, [id]: value }))
    keep({ status: 'loading' })
    api.get(`/explorer/sites/${id}/villages`)
      .then(({ data }) => keep({ status: 'ready', list: data }))
      .catch(() => keep({ status: 'error' }))
  }, [])
  return { expanded, villages, toggle }
}

/** The ticked sites; a new view starts without any. */
function useSelection(viewKey, items) {
  const [selected, setSelected] = useState(() => new Set())
  useEffect(() => setSelected(new Set()), [viewKey])
  const select = useCallback((id, on) => setSelected((prev) => {
    const next = new Set(prev)
    if (on) next.add(id)
    else next.delete(id)
    return next
  }), [])
  const selectAll = (on) => setSelected(new Set(on ? items.map((r) => r.id) : []))
  return { selected, select, selectAll }
}

function useCopyIds() {
  const toast = useToast()
  return async (codes) => {
    try {
      await navigator.clipboard.writeText(codes.join('\n'))
      toast.success(`${plural(codes.length, 'ID')} copied`)
    } catch {
      toast.error('Copy failed', 'Your browser did not allow copying.')
    }
  }
}

function NoMatch({ filtered, onClear }) {
  return (
    <div className="xp-empty">
      <b>{filtered ? 'No sites match' : 'No sites yet'}</b>
      {filtered && (
        <>
          <span>Change the search or remove a filter.</span>
          <button type="button" className="ik-second-button" onClick={onClear}>Clear search and filters</button>
        </>
      )}
    </div>
  )
}

const Bones = () => (
  <>
    <div className="ik-card ik-bones xp-sites" aria-hidden="true"><i /><i /></div>
    <p className="sr-only" role="status">Loading the sites</p>
  </>
)

/**
 * Explorer's list (UEP-11, UEP-81): find a site and open it. The title row
 * with the filters, and one table. Search, filters and sort live in the URL.
 */
export default function ExplorerList() {
  const { user } = useAuth()
  const isContractor = user?.role?.name === 'Contractor'
  const [params, setParams] = useSearchParams()
  useLegacyLinks(params, setParams)
  const state = useMemo(() => readListState(params), [params])
  const search = listSearch(state)
  const viewKey = JSON.stringify(apiParams(state))
  const filtered = isFiltered(state)

  const list = useSiteList(state, search)
  const allTotal = useAllTotal(list, filtered)
  const arriving = useArrival(list)
  const { expanded, villages, toggle } = useVillages(viewKey)
  const { selected, select, selectAll } = useSelection(viewKey, list.items)
  const { busy, save } = useFileExport()
  const copyIds = useCopyIds()
  const scrollRef = useRef(null)
  const onScroll = useScrollMemory(scrollRef, list, search)

  const [options, setOptions] = useState(null)
  useEffect(() => {
    api.get('/explorer/sites/filters').then(({ data }) => setOptions(data)).catch(() => {})
  }, [])

  const change = (patch) => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0
    setParams(listParams({ ...state, ...patch }), { replace: true })
  }
  const clearAll = () => change({ q: '', filters: {} })
  const [correcting, setCorrecting] = useState(false)
  const isEmpty = list.status === 'ready' && list.items.length === 0

  return (
    <>
      <TitleRow>
        <h1><i>Explorer</i></h1>
        <output className="xp-count" aria-live="polite">{countText(list.total, allTotal, filtered)}</output>
        <ListFilters options={options} filters={state.filters} isContractor={isContractor} isFiltered={filtered} count={countText(list.total, allTotal, filtered)}
          onChange={(key, value) => change({ filters: { ...state.filters, [key]: value } })} onClear={clearAll} />
      </TitleRow>
      {list.status === 'error' ? <InsightsFailed what="The sites" onRetry={list.retry} />
        : list.status === 'loading' && !list.items.length ? <Bones />
          : (
            <section className="ik-card xp-sites" aria-label="All sites">
              {isEmpty ? <NoMatch filtered={filtered} onClear={clearAll} /> : (
                <SiteTable list={list} state={state} isContractor={isContractor} arriving={arriving}
                  onSort={(key) => change(nextSort(state, key))}
                  selected={selected} onSelect={select} onSelectAll={selectAll}
                  expanded={expanded} villages={villages} onToggle={toggle} scrollRef={scrollRef} onScroll={onScroll} />
              )}
              <BulkBar count={selected.size} exporting={busy}
                onExport={can(user, FEATURE.EXPORTS) ? () => save('/explorer/sites/export', { ...apiParams(state), ids: [...selected] }, 'selected_sites.xlsx') : undefined}
                onCorrect={mayCorrect(user) ? () => setCorrecting(true) : undefined}
                onCopy={() => copyIds(list.items.filter((r) => selected.has(r.id)).map((r) => r.site_code))}
                onClear={() => selectAll(false)} />
            </section>
          )}
      {correcting && <CorrectPanel ids={[...selected]} onClose={() => setCorrecting(false)} onSaved={() => { setCorrecting(false); selectAll(false); list.retry() }} />}
    </>
  )
}
