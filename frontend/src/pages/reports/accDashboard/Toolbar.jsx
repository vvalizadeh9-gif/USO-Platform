import { DownloadIcon, MoonIcon, SunIcon } from '../../drivetest/dashboard/icons'
import StreamTabs from './StreamTabs'

/** Title, stream tabs, as-of note, filter chips and the page's controls. */
export default function Toolbar({ data, isContractor, tab, onTab, scope, setScope, unit, setUnit, years, theme, onTheme, onExport, exporting }) {
  const provinces = data?.provinces ?? []
  const contractors = data?.contractors ?? []
  const provinceName = provinces.find((p) => p.id === scope.provinceId)?.name
  const contractorName = contractors.find((c) => c.id === scope.contractorId)?.name
  const pastYear = scope.year !== 'all' && data && !data.as_of_today
  // A contractor always sees only its own villages: no picker, no chip.
  const showContractor = !isContractor
  return (
    <header className="top">
      <div className="ttl"><h1>Acceptance</h1></div>
      <StreamTabs value={tab} onChange={onTab} />
      <span className="asof">{pastYear ? `Totals as of the end of ${scope.year}` : 'Totals as of today'}</span>
      <span className="fchips">
        {provinceName && (
          <button className="chip" onClick={() => setScope({ provinceId: null })} aria-label="Remove province filter">
            {provinceName}<span aria-hidden="true">×</span>
          </button>
        )}
        {contractorName && showContractor && (
          <button className="chip" onClick={() => setScope({ contractorId: null })} aria-label="Remove contractor filter">
            {contractorName}<span aria-hidden="true">×</span>
          </button>
        )}
      </span>
      <span className="sp" />
      <label className="sel yr">
        <span className="pf">Year</span>
        <select aria-label="Year" value={scope.year} onChange={(e) => setScope({ year: e.target.value })}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
          <option value="all">All years</option>
        </select>
      </label>
      <label className="sel">
        <span className="pf">Province</span>
        <select aria-label="Province" value={scope.provinceId ?? ''} onChange={(e) => setScope({ provinceId: e.target.value ? Number(e.target.value) : null })}>
          <option value="">All provinces</option>
          {provinces.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      {showContractor && (
        <label className="sel">
          <span className="pf">Contractor</span>
          <select aria-label="Contractor" value={scope.contractorId ?? ''} onChange={(e) => setScope({ contractorId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">All contractors</option>
            {contractors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      <div className="seg" role="group" aria-label="Count by">
        {['villages', 'sites'].map((u) => (
          <button key={u} className={unit === u ? 'on' : ''} aria-pressed={unit === u} onClick={() => setUnit(u)}>
            {u === 'sites' ? 'Sites' : 'Villages'}
          </button>
        ))}
      </div>
      <button className="ib" aria-label="Export" onClick={onExport} disabled={exporting}><DownloadIcon /></button>
      <button className="tg" role="switch" aria-checked={theme === 'dark'}
        aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={onTheme}>
        <SunIcon /><MoonIcon />
      </button>
    </header>
  )
}
