import { DownloadIcon, MoonIcon, SunIcon } from './icons'

/** Title, as-of note, filter chips and the page's controls. */
export default function Toolbar({ data, scope, setScope, unit, setUnit, years, theme, onTheme, onExport, exporting, onView, views }) {
  const provinces = data?.provinces ?? []
  const contractors = data?.contractors ?? []
  const provinceName = provinces.find((p) => p.id === scope.provinceId)?.name
  const contractorName = contractors.find((c) => c.id === scope.contractorId)?.name
  const pastYear = scope.year !== 'all' && data && !data.as_of_today
  const asOf = pastYear ? `Totals as of the end of ${scope.year}` : 'Totals as of today'
  const lockedContractor = contractors.length === 1 && data?.contractor_id != null

  return (
    <header className="top">
      <div className="ttl">
        <h1>Drive test</h1>
        <span className="asof">{asOf}</span>
      </div>
      <span className="fchips">
        {provinceName && (
          <button className="chip" onClick={() => setScope({ provinceId: null })} aria-label="Remove province filter">
            {provinceName}<span aria-hidden="true">×</span>
          </button>
        )}
        {contractorName && !lockedContractor && (
          <button className="chip" onClick={() => setScope({ contractorId: null })} aria-label="Remove contractor filter">
            {contractorName}<span aria-hidden="true">×</span>
          </button>
        )}
      </span>
      <span className="sp" />
      <nav className="views" aria-label="Other views">
        {views.map((v) => (
          <button key={v.key} onClick={() => onView(v.key)}>{v.label}</button>
        ))}
      </nav>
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
      {!lockedContractor && (
        <label className="sel">
          <span className="pf">Contractor</span>
          <select aria-label="Contractor" value={scope.contractorId ?? ''} onChange={(e) => setScope({ contractorId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">All contractors</option>
            {contractors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      <div className="seg" role="group" aria-label="Count by">
        {['sites', 'villages'].map((u) => (
          <button key={u} className={unit === u ? 'on' : ''} aria-pressed={unit === u} onClick={() => setUnit(u)}>
            {u === 'sites' ? 'Sites' : 'Villages'}
          </button>
        ))}
      </div>
      <button className="ib" aria-label="Export" onClick={onExport} disabled={exporting}><DownloadIcon /></button>
      <button
        className="tg"
        role="switch"
        aria-checked={theme === 'dark'}
        aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        onClick={onTheme}
      >
        <SunIcon /><MoonIcon />
      </button>
    </header>
  )
}
