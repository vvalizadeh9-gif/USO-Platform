// ICT / CRA filing's village list (UEP-32 §2.3): one row per village, problem
// villages first. The selected row gets the light tint and a cobalt edge.
import Icon from '../../components/Icon'
import { formatNumber } from '../../lib/numbers'
import TechChips from './TechChips'
import { statusPill } from './panelModel'

function Row({ row, selected, leaving, showContractor, onSelect }) {
  const pill = statusPill(row)
  return (
    <tr
      className={`fr-row${selected ? ' is-selected' : ''}${leaving ? ' is-leaving' : ''}`}
      aria-selected={selected}
      onClick={() => onSelect(row.village_id)}
    >
      <td>
        <button type="button" className="fr-row-btn" aria-current={selected ? 'true' : undefined}
          onClick={(e) => { e.stopPropagation(); onSelect(row.village_id) }}>
          <span className="fr-vname fa" dir="auto">{row.village_name || row.village_code}</span>
          <span className="fr-sub">{row.village_code}</span>
        </button>
      </td>
      <td className="fr-hide-sm fr-hide-md">
        <span className="fr-site">{row.site_code}</span>
        <span className="fr-sub fa" dir="auto">{row.province}</span>
      </td>
      {showContractor && <td className="fr-contractor fr-hide-sm fr-hide-md">{row.contractor}</td>}
      <td><TechChips techs={row.techs} /></td>
      <td className="fr-hide-sm">
        <span className={`fr-pill is-${pill.tone}`} title={pill.title}>{pill.label}</span>
        {row.with_others && (
          <span className={`fr-sub fr-holder${row.stale ? ' is-stale' : ''}`}>
            {row.basket_owner}{row.stale ? ' · no update' : ''}
          </span>
        )}
      </td>
      <td className={`fr-days${row.over_sla ? ' is-late' : ''}`}>{formatNumber(row.days_in_basket)}</td>
    </tr>
  )
}

export default function VillageList({
  rows, loading, error, onRetry, selectedId, leavingId, onSelect, query, onQuery,
  showContractor, contractors, contractorId, onContractor, countLabel,
}) {
  return (
    <section className="fr-card fr-list" aria-label="Villages">
      <div className="fr-toolbar">
        <label className="fr-search">
          <Icon name="search" size={16} />
          <span className="sr-only">Search villages</span>
          <input value={query} placeholder="Village, code or site" onChange={(e) => onQuery(e.target.value)} />
        </label>
        {showContractor && (
          <label className="fr-select">
            <span className="sr-only">Contractor</span>
            <select value={contractorId || ''} onChange={(e) => onContractor(e.target.value || null)}>
              <option value="">Contractor</option>
              {contractors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        {countLabel && <span className="fr-count">{countLabel}</span>}
      </div>
      <div className="fr-scroll">
        {error && (
          <div className="fl-error" role="alert">
            <span>{error}</span>
            <button type="button" className="fr-btn fr-btn-sm" onClick={onRetry}>Retry</button>
          </div>
        )}
        {!error && !loading && rows.length === 0 && (
          <div className="fr-empty"><Icon name="checkmark--outline" size={20} /><span>Nothing to fill</span></div>
        )}
        {rows.length > 0 && (
          <table className="fr-table">
            <colgroup>
              <col />
              <col className="fr-col-site fr-hide-sm fr-hide-md" />
              {showContractor && <col className="fr-col-contractor fr-hide-sm fr-hide-md" />}
              <col className="fr-col-tech" />
              <col className="fr-col-status fr-hide-sm" />
              <col className="fr-col-days" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Village</th>
                <th scope="col" className="fr-hide-sm fr-hide-md">Site · province</th>
                {showContractor && <th scope="col" className="fr-hide-sm fr-hide-md">Contractor</th>}
                <th scope="col">Technology</th>
                <th scope="col" className="fr-hide-sm">Status</th>
                <th scope="col" className="fr-days">Days</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <Row key={row.case_id} row={row} selected={row.village_id === selectedId}
                  leaving={row.village_id === leavingId} showContractor={showContractor} onSelect={onSelect} />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}
