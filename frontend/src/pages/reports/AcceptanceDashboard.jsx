import '@fontsource/plus-jakarta-sans/latin-700.css'
import '@fontsource/plus-jakarta-sans/latin-800.css'
import '../drivetest/dashboard/dtx.css'
import './accDashboard/acx.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../../api/client'
import { useFillPage } from '../../components/pageMode'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { describeBlobError, filenameFrom, saveBlob } from '../../lib/download'
import { useFetch, useTheme } from '../drivetest/dashboard/hooks'
import AgeChart from './accDashboard/AgeChart'
import DetailsPanel from './accDashboard/DetailsPanel'
import KpiTiles from './accDashboard/KpiTiles'
import MonthChart from './accDashboard/MonthChart'
import MonthFocus from './accDashboard/MonthFocus'
import RemainingList from './accDashboard/RemainingList'
import Toolbar from './accDashboard/Toolbar'
import { STREAMS, fmt, remainingOf, resolveFocus, rowFilters, scopeParams } from './accDashboard/model'

const FIRST_YEAR = 1397
const TAB_KEYS = new Set(STREAMS.map((s) => s.key))

/** The Acceptance dashboard (UEP-46): the Drive Test dashboard's layout for
 * three streams. Figures from `GET /acceptance/dashboard`, plans from
 * `/acceptance/progress`, details from `/acceptance/dashboard/drill`.
 * `?tab=`, `?year=` and `?month=` stay in the address. */
export default function AcceptanceDashboard() {
  useFillPage()
  const toast = useToast()
  const { user } = useAuth()
  const isContractor = user?.role?.name === 'Contractor'
  const [theme, toggleTheme] = useTheme()
  const [params, setParams] = useSearchParams()
  const [picked, setPicked] = useState({ provinceId: null, contractorId: null })
  const [unit, setUnit] = useState('villages')
  const [view, setView] = useState('m')
  const [selected, setSelected] = useState(null)
  const [drill, setDrill] = useState(null)
  const [exporting, setExporting] = useState(false)
  const opener = useRef(null)

  const tab = TAB_KEYS.has(params.get('tab')) ? params.get('tab') : 'village'
  const year = params.get('year') ?? undefined
  const scope = { ...picked, year }
  const { data, error } = useFetch('/acceptance/dashboard', scopeParams(scope))
  const allYears = year === 'all'
  const progressParams = { ...scopeParams({ ...picked }), year: allYears ? undefined : year ?? data?.today.year }
  const progress = useFetch('/acceptance/progress', progressParams, Boolean(data) && !allYears).data
  const currentYear = data?.today.year
  const years = useMemo(() => {
    const top = currentYear ?? FIRST_YEAR
    return Array.from({ length: top - FIRST_YEAR + 1 }, (_, i) => String(top - i))
  }, [currentYear])
  const shownScope = { ...scope, year: year ?? (currentYear ? String(currentYear) : '') }
  const periods = useMemo(() => data?.periods ?? [], [data])
  const focus = resolveFocus(monthIndex(params.get('month'), periods), periods)

  const update = useCallback((changes) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [k, v] of Object.entries(changes)) {
        if (v == null) next.delete(k)
        else next.set(k, v)
      }
      return next
    })
  }, [setParams])
  const setScope = useCallback((patch) => {
    if ('year' in patch) update({ year: patch.year, month: null })
    const { year: _y, ...rest } = patch
    if (Object.keys(rest).length) setPicked((s) => ({ ...s, ...rest }))
  }, [update])
  const setFocus = useCallback((i) => {
    const p = periods[i]
    if (p) update({ month: `${p.year}-${String(p.month).padStart(2, '0')}` })
  }, [periods, update])
  const step = useCallback((d) => setFocus(Math.max(0, Math.min(periods.length - 1, focus + d))), [focus, periods.length, setFocus])
  const pick = useCallback((i) => (allYears ? setScope({ year: String(periods[i].year) }) : setFocus(i)), [allYears, periods, setScope, setFocus])
  const onTab = useCallback((key) => { setSelected(null); update({ tab: key }) }, [update])

  const openDrill = useCallback((root, filters, el) => {
    opener.current = el ?? document.activeElement
    setDrill({ root, stream: tab, filters })
  }, [tab])
  const closeDrill = useCallback(() => {
    setDrill(null)
    opener.current?.focus?.()
  }, [])
  useKeys({ drill, closeDrill, selected, setSelected, allYears, step })

  const download = useCallback(async (path, query, fallback) => {
    setExporting(true)
    try {
      const res = await api.get(path, { params: query, responseType: 'blob' })
      saveBlob(res.data, filenameFrom(res.headers, fallback))
    } catch (err) {
      toast.error('Export failed', await describeBlobError(err))
    } finally {
      setExporting(false)
    }
  }, [toast])
  const exportPage = () => download('/acceptance/progress/export', scopeParams(picked), 'acceptance-progress.xlsx')
  const exportList = (query) => download('/acceptance/sites/export', query, 'acceptance-sites.xlsx')

  const plans = {
    available: Boolean(data?.plans_available) && progress?.plans_available !== false,
    internal: Boolean(data?.plans_available) && unit === 'villages' && progress?.internal_visible !== false,
    contractor: Boolean(data?.plans_available) && unit === 'villages',
  }
  const chartPlans = allYears ? {} : { internal_plan: plans.internal, contractor_plan: plans.contractor, internal_plan_cumulative: plans.internal }
  const remaining = data?.remaining[tab]
  const settleKey = `${tab}|${year}|${picked.provinceId}|${picked.contractorId}`

  return (
    <div className="dtx acx" data-testid="acc-dashboard">
      <Toolbar data={data} isContractor={isContractor} tab={tab} onTab={onTab} scope={shownScope} setScope={setScope}
        unit={unit} setUnit={setUnit} years={years} theme={theme} onTheme={toggleTheme} onExport={exportPage} exporting={exporting} />
      {error && !data && <p className="err" role="alert">Could not load the dashboard. Refresh to try again.</p>}
      {data && (
        <>
          <div className="settle" key={settleKey} style={{ display: 'contents' }}>
            <KpiTiles totals={data.totals} stream={tab} unit={unit} isContractor={isContractor} onOpen={(key, el) => openDrill(key, [], el)} />
          </div>
          <div className="r3">
            <section className="card">
              <div className="ch">
                <h2>{allYears ? 'Year by year' : 'Month by month'}</h2>
                <ChartLegend view={view} plans={allYears ? {} : plans} />
                <span className="sp" />
                <div className="seg" role="group" aria-label="Chart view">
                  <button className={view === 'm' ? 'on' : ''} aria-pressed={view === 'm'} onClick={() => setView('m')}>{allYears ? 'Each year' : 'Each month'}</button>
                  <button className={view === 'c' ? 'on' : ''} aria-pressed={view === 'c'} onClick={() => setView('c')}>Running total</button>
                </div>
              </div>
              <MonthChart periods={periods} progress={progress} stream={tab} unit={unit} view={view}
                focus={allYears ? -1 : focus} onPick={pick} allYears={allYears} plans={chartPlans} />
            </section>
            {periods[focus] && !allYears ? (
              <MonthFocus period={periods[focus]} progress={progress} stream={tab} unit={unit} today={data.today} plans={plans}
                canPrev={focus > 0} canNext={focus < periods.length - 1} onPrev={() => step(-1)} onNext={() => step(1)} />
            ) : (
              <YearNote periods={periods} stream={tab} unit={unit} />
            )}
          </div>
          <div className="r4">
            <RemainingList rows={remaining.rows} unit={unit} selected={selected} onSelect={setSelected}
              onOpen={(row, el) => openDrill('remaining', rowFilters(row), el)} todayOnly={data.status_today_only} />
            <AgeChart ages={remaining.ages} unit={unit} selected={selected} onClear={() => setSelected(null)} />
          </div>
        </>
      )}
      <DetailsPanel drill={drill} setDrill={setDrill} scope={picked} unit={unit} onClose={closeDrill} onExport={exportList} />
    </div>
  )
}

/** ?month=1405-07 as an index into the periods, or null. */
function monthIndex(value, periods) {
  if (!value) return null
  const [y, m] = value.split('-').map(Number)
  const i = periods.findIndex((p) => p.year === y && p.month === m)
  return i >= 0 ? i : null
}

function useKeys({ drill, closeDrill, selected, setSelected, allYears, step }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && drill) return closeDrill()
      if (e.key === 'Escape' && selected) return setSelected(null)
      if (drill || allYears || /SELECT|INPUT|TEXTAREA/.test(e.target.tagName) || e.target.getAttribute?.('role') === 'tab') return undefined
      if (e.key === 'ArrowLeft') step(-1)
      if (e.key === 'ArrowRight') step(1)
      return undefined
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drill, closeDrill, selected, setSelected, allYears, step])
}

function ChartLegend({ view, plans }) {
  if (view === 'c') {
    return (
      <span className="lg">
        <span><i style={{ background: 'var(--done)' }} />Total DT done</span>
        <span><i style={{ background: 'var(--ok)' }} />Total approved</span>
        <span><i style={{ background: 'var(--pending)', opacity: 0.4 }} />Remaining (the gap)</span>
        {plans.internal && <span><i className="ln ln-pip" />Internal PIP</span>}
      </span>
    )
  }
  return (
    <span className="lg">
      <span><i style={{ background: 'linear-gradient(var(--done2),var(--done))' }} />DT done</span>
      <span><i style={{ background: 'linear-gradient(var(--ok2),var(--ok))' }} />Approved</span>
      {plans.internal && <span><i className="ln ln-pip" />Internal PIP</span>}
      {plans.contractor && <span><i className="ln ln-cpip" />Contractor PIP</span>}
      <span className="lg-pc"><span className="dpill p-up">▲</span><span className="dpill p-dn ok">▼</span>remaining change</span>
    </span>
  )
}

function YearNote({ periods, stream, unit }) {
  const last = [...periods].reverse().find((p) => !p.future)
  return (
    <section className="card" aria-label="All years">
      <div className="fmh"><b>All years</b></div>
      <div className="empty">Click a year to open it month by month.</div>
      {last && <div className="mpn">Remaining now: <b>{fmt(remainingOf(last, stream, unit).end)}</b> {unit}</div>}
    </section>
  )
}
