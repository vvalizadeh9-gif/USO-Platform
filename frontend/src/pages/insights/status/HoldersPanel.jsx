// "Who holds it, and for how long": the side panel behind every click on
// Status. The filters are chips (× removes one; removing the last closes the
// panel); each section groups the same villages by a key not yet filtered on,
// and a row adds its filter. The footer downloads exactly those villages.
import { useState } from 'react'
import AgeBands from '../../../components/insights/AgeBands'
import CountUp from '../../../components/insights/CountUp'
import SidePanel from '../../../components/insights/SidePanel'
import { fmtDays } from '../../../components/insights/insightsModel'
import { download, useInsights } from '../../../components/insights/useInsights'
import { useToast } from '../../../context/ToastContext'
import { describeBlobError } from '../../../lib/download'
import { addFilter, filterParams, removeFilter, sectionView } from './model'

const FILTER_OF = { stage: 'col' }

export default function HoldersPanel({ filters, scopeParam, canExport, onChange, onClose }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const query = { f: filterParams(filters), ...(scopeParam ? { scope: scopeParam } : {}) }
  const { data, error } = useInsights('/kpi/status/panel', query)
  // A new filter set cross-fades the sections in again (UEP-50 §6).
  const fade = query.f

  const remove = (key) => {
    const next = removeFilter(filters, key)
    if (next.length) onChange(next)
    else onClose()
  }
  const excel = async () => {
    setBusy(true)
    try {
      await download('/kpi/status/panel/villages.xlsx', query, 'UEP-status-panel.xlsx')
    } catch (err) {
      toast.error('Export failed', await describeBlobError(err, 'Could not export these villages.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SidePanel open onClose={onClose} label="Who holds it, and for how long">
      <div className="ins-dh">
        <div>
          <span className="ins-label">Who holds it, and for how long</span>
          <b className="ins-pn num">
            {data ? <CountUp value={data.total} /> : '—'} villages
          </b>
          {data && <span className="ins-sub">{data.sites.toLocaleString('en-US')} sites · oldest {fmtDays(data.oldest_days)}</span>}
        </div>
        <button type="button" className="ins-ib" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <div className="ins-chips">
        {(data?.filters ?? filters.map((f) => ({ ...f, label: f.value }))).map((f) => (
          <span key={f.key} className="ins-chip">
            {f.label}
            <button type="button" className="ins-x" aria-label={`Remove ${f.label}`} onClick={() => remove(f.key)}>×</button>
          </span>
        ))}
      </div>
      {error && <p className="ins-note" role="alert">{error}</p>}
      {data && (
        <>
          <div key={`${fade}:ages`} className="ins-dsec"><AgeBands bands={data.ages} /></div>
          {data.sections.map((section) => {
            const { shown, more } = sectionView(section.rows)
            const max = shown[0]?.count || 1
            return (
              <div key={`${fade}:${section.key}`} className="ins-dsec">
                <span className="ins-label">{section.title}</span>
                {shown.map((row) => (
                  <button key={row.key} type="button" className="ins-drow"
                    onClick={() => onChange(addFilter(filters, FILTER_OF[section.key] ?? section.key, row.key))}>
                    <span dir="auto">{row.label}</span>
                    <span className="ins-bt"><i className="is-air" style={{ width: `${(row.count * 100) / max}%` }} /></span>
                    <span className="ins-muted num">{fmtDays(row.oldest_days)}</span>
                    <b className="num">{row.count.toLocaleString('en-US')}</b>
                  </button>
                ))}
                {more > 0 && <span className="ins-muted ins-more">+{more} more</span>}
              </div>
            )
          })}
          {canExport && data.total > 0 && (
            <button type="button" className="ins-wide" onClick={excel} disabled={busy} aria-busy={busy || undefined}>
              {busy ? 'Building…' : `Open the ${data.total.toLocaleString('en-US')} villages · Excel`}
            </button>
          )}
        </>
      )}
    </SidePanel>
  )
}
