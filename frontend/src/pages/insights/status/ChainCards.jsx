// The five chain cards over every Status tab: count, share of the total, and
// "+n vs national" when the scope is narrower than the country. A count
// downloads the villages it counts.
import { useState } from 'react'
import CountUp from '../../../components/insights/CountUp'
import { download } from '../../../components/insights/useInsights'
import { useToast } from '../../../context/ToastContext'
import { describeBlobError } from '../../../lib/download'
import { chainCards, fmtVs } from './model'

export default function ChainCards({ chain, own, scopeParam, canExport }) {
  const cards = chainCards(chain, own)
  return (
    <section className={`ins-chain is-${cards.length}`} aria-label="Where everything stands">
      {cards.map((card, i) => (
        <div key={card.key} className={`ins-ch ins-rise is-${card.tone}`} style={{ '--i': i }}>
          <span className="ins-label">{card.label}</span>
          <ChainNumber card={card} scopeParam={scopeParam} canExport={canExport} />
          <span className="ins-sub">
            {i === 0
              ? `${card.sites.toLocaleString('en-US')} sites`
              : <>{card.pct == null ? '—' : `${Math.round(card.pct)}% of total`}
                {card.vsNational != null && (
                  <> <span className={`ins-pill ${card.vsNational >= 0 ? 'is-ok' : 'is-bad'}`}>{fmtVs(Math.round(card.vsNational))}</span></>
                )}</>}
          </span>
        </div>
      ))}
    </section>
  )
}

function ChainNumber({ card, scopeParam, canExport }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const number = <CountUp value={card.villages} className="ins-mid num" />
  if (!canExport || !card.villages) return number
  const label = `Export ${card.label} – ${card.villages.toLocaleString('en-US')} villages to Excel`
  const run = async () => {
    setBusy(true)
    try {
      await download('/kpi/status/drill.xlsx', { column: card.key, unit: 'villages', ...(scopeParam ? { scope: scopeParam } : {}) }, 'UEP-status.xlsx')
    } catch (err) {
      toast.error('Export failed', await describeBlobError(err, 'Could not export these villages.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <button type="button" className="ins-num-button" onClick={run} disabled={busy} aria-busy={busy || undefined}
      aria-label={label} title={label}>
      {number}
    </button>
  )
}
