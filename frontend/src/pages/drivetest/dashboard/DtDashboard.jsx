import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/plus-jakarta-sans/latin-700.css'
import '@fontsource/plus-jakarta-sans/latin-800.css'
import './dtx.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import api from '../../../api/client'
import { describeBlobError, filenameFrom, saveBlob } from '../../../lib/download'
import { useToast } from '../../../context/ToastContext'
import { useFillPage } from '../../../components/pageMode'
import DetailsPanel from './DetailsPanel'
import KpiTiles from './KpiTiles'
import MonthChart from './MonthChart'
import MonthFocus from './MonthFocus'
import PendingList from './PendingList'
import Toolbar from './Toolbar'
import WaitingChart from './WaitingChart'
import { useDashboardData, useTheme } from './hooks'

const FIRST_YEAR = 1397

/** The Drive Test dashboard (UEP-45): one screen, every figure from
 * `GET /drive-test/dashboard`, details from `/drive-test/dashboard/drill`. */
export default function DtDashboard({ views = [], onView = () => {} }) {
  useFillPage()
  const toast = useToast()
  const [theme, toggleTheme] = useTheme()
  const [scope, setScopeState] = useState({ year: null, provinceId: null, contractorId: null })
  const [unit, setUnit] = useState('sites')
  const [view, setView] = useState('m')
  const [focus, setFocus] = useState(null)
  const [selected, setSelected] = useState(null)
  const [drill, setDrill] = useState(null)
  const [exporting, setExporting] = useState(false)
  const opener = useRef(null)

  const query = { ...scope, year: scope.year ?? undefined }
  const { data, error } = useDashboardData(query)
  const currentYear = data?.today.year
  const years = useMemo(() => {
    const top = currentYear ?? FIRST_YEAR
    return Array.from({ length: top - FIRST_YEAR + 1 }, (_, i) => String(top - i))
  }, [currentYear])
  const shownScope = { ...scope, year: scope.year ?? (currentYear ? String(currentYear) : '') }
  const allYears = shownScope.year === 'all'
  const periods = useMemo(() => data?.periods ?? [], [data])
  const focusIndex = resolveFocus(focus, periods)

  const setScope = useCallback((patch) => {
    setScopeState((s) => ({ ...s, ...patch }))
    if ('year' in patch) setFocus(null)
  }, [])
  const step = useCallback((d) => {
    setFocus(() => Math.max(0, Math.min(periods.length - 1, focusIndex + d)))
  }, [periods.length, focusIndex])
  const pick = useCallback((i) => {
    if (allYears) setScope({ year: String(periods[i].year) })
    else setFocus(i)
  }, [allYears, periods, setScope])

  const openDrill = useCallback((root, filters, el) => {
    opener.current = el ?? document.activeElement
    setDrill({ root, filters })
  }, [])
  const closeDrill = useCallback(() => {
    setDrill(null)
    opener.current?.focus?.()
  }, [])

  useKeys({ drill, closeDrill, selected, setSelected, allYears, step })

  const download = useCallback(async (path, params, fallback) => {
    setExporting(true)
    try {
      const res = await api.get(path, { params, responseType: 'blob' })
      saveBlob(res.data, filenameFrom(res.headers, fallback))
    } catch (err) {
      toast.error('Export failed', await describeBlobError(err))
    } finally {
      setExporting(false)
    }
  }, [toast])
  const exportPage = () => download('/drive-test/export', scope.provinceId == null ? {} : { province_id: scope.provinceId }, 'dt-delivery.xlsx')
  const exportList = (link) => download('/drive-test/sites/export', Object.fromEntries(new URLSearchParams(link.split('?')[1])), 'dt-sites.xlsx')

  const openTile = (key, el) => {
    if (key === 'ongoing' || key === 'problematic') {
      const value = key === 'ongoing' ? 'og' : 'pr'
      openDrill('pending', [{ key: 'state', value, label: key === 'ongoing' ? 'Ongoing' : 'Problematic' }], el)
    } else openDrill(key, [], el)
  }
  const openRow = (row, el) => {
    const filters = row.kind === 'state'
      ? [{ key: 'state', value: row.value, label: row.label }]
      : [{ key: 'state', value: 'pr', label: 'Problematic' }, { key: 'category', value: row.value, label: row.label }]
    openDrill('pending', filters, el)
  }

  const showPlan = Boolean(data?.plan_available) && unit === 'sites'
  return (
    <div className="dtx" data-testid="dt-dashboard">
      <Toolbar data={data} scope={shownScope} setScope={setScope} unit={unit} setUnit={setUnit} years={years}
        theme={theme} onTheme={toggleTheme} onExport={exportPage} exporting={exporting} views={views} onView={onView} />
      {error && !data && <p className="err" role="alert">Could not load the dashboard. Refresh to try again.</p>}
      {data && (
        <>
          <KpiTiles totals={data.totals} todayOnly={data.status_today_only} onOpen={openTile} />
          <div className="r3">
            <section className="card">
              <div className="ch">
                <h2>{allYears ? 'Year by year' : 'Month by month'}</h2>
                <ChartLegend view={view} showPlan={showPlan} />
                <span className="sp" />
                <div className="seg" role="group" aria-label="Chart view">
                  <button className={view === 'm' ? 'on' : ''} aria-pressed={view === 'm'} onClick={() => setView('m')}>{allYears ? 'Each year' : 'Each month'}</button>
                  <button className={view === 'c' ? 'on' : ''} aria-pressed={view === 'c'} onClick={() => setView('c')}>Running total</button>
                </div>
              </div>
              <MonthChart periods={periods} unit={unit} view={view} focus={allYears ? -1 : focusIndex} onPick={pick} allYears={allYears} showPlan={showPlan} />
            </section>
            {periods[focusIndex] && !allYears ? (
              <MonthFocus period={periods[focusIndex]} today={data.today} unit={unit} showPlan={data.plan_available}
                canPrev={focusIndex > 0} canNext={focusIndex < periods.length - 1} onPrev={() => step(-1)} onNext={() => step(1)} />
            ) : (
              <YearNote periods={periods} unit={unit} />
            )}
          </div>
          <div className="r4">
            <PendingList pending={data.pending} unit={unit} selected={selected} onSelect={setSelected} onOpen={openRow} todayOnly={data.status_today_only} />
            <WaitingChart ages={data.pending.ages} unit={unit} selected={selected} onClear={() => setSelected(null)} />
          </div>
        </>
      )}
      <DetailsPanel drill={drill} setDrill={setDrill} scope={shownScope} unit={unit} onClose={closeDrill} onExport={exportList} />
    </div>
  )
}

/** The open month for this year, else December; an explicit pick wins. */
function resolveFocus(focus, periods) {
  if (focus != null && focus < periods.length) return focus
  const open = periods.findIndex((p) => p.is_open)
  if (open >= 0) return open
  const last = periods.map((p) => !p.future).lastIndexOf(true)
  return Math.max(0, last)
}

function useKeys({ drill, closeDrill, selected, setSelected, allYears, step }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && drill) return closeDrill()
      if (e.key === 'Escape' && selected) return setSelected(null)
      if (drill || allYears || /SELECT|INPUT|TEXTAREA/.test(e.target.tagName)) return undefined
      if (e.key === 'ArrowLeft') step(-1)
      if (e.key === 'ArrowRight') step(1)
      return undefined
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drill, closeDrill, selected, setSelected, allYears, step])
}

function ChartLegend({ view, showPlan }) {
  if (view === 'c') {
    return (
      <span className="lg">
        <span><i style={{ background: 'var(--air)' }} />Total on air</span>
        <span><i style={{ background: 'var(--done)' }} />Total drive-tested</span>
        <span><i style={{ background: 'var(--pending)', opacity: 0.35 }} />Pending (the gap)</span>
      </span>
    )
  }
  return (
    <span className="lg">
      <span><i style={{ background: 'var(--air)' }} />On air</span>
      <span><i style={{ background: 'linear-gradient(var(--done2),var(--done))' }} />Drive-tested</span>
      {showPlan && <span><i className="ln" />PIP</span>}
      <span className="lg-pc"><span className="dpill p-up">▲</span><span className="dpill p-dn">▼</span>pending change</span>
    </span>
  )
}

function YearNote({ periods, unit }) {
  const last = [...periods].reverse().find((p) => !p.future)
  return (
    <section className="card" aria-label="All years">
      <div className="fmh"><b>All years</b></div>
      <div className="empty">Click a year to open it month by month.</div>
      {last && <div className="mpn">Pending now: <b>{(last.pending_end[unit] ?? 0).toLocaleString('en-US')}</b> {unit}</div>}
    </section>
  )
}
