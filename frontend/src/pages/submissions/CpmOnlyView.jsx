// UEP-62/63: villages DT done in CPM with no SSV in UEP (they cannot enter a
// batch), the villages the Mojri tracker lists as sent (counted), each with
// "Send to ICT after all", and the tracker villages not DT done (mismatch).
import { useCallback, useEffect, useState } from 'react'
import { detailMessage } from '../../lib/apiError'
import { formatNumber } from '../../lib/numbers'
import * as api from './api'
import { CardError, CardHead, GregorianDay, SkeletonRows, Tag } from './parts'

export default function CpmOnlyView({ canAct, switcher }) {
  const [state, setState] = useState({ data: null, error: '' })
  const [showCounted, setShowCounted] = useState(false)
  const [actionError, setActionError] = useState('')
  const load = useCallback(() => {
    api.fetchCpmOnly()
      .then((data) => setState({ data, error: '' }))
      .catch((err) => setState({ data: null, error: detailMessage(err, 'The list did not load.') }))
  }, [])
  useEffect(load, [load])

  async function sendAfterAll(id) {
    setActionError('')
    try { await api.sendAfterAll([id]); load() } catch (err) { setActionError(detailMessage(err, 'Not changed.')) }
  }

  const d = state.data
  const rows = (d?.rows || []).filter((r) => showCounted || !r.counted)
  return (
    <article className="sb-card sb-list sb-full" aria-labelledby="sb-cpm-title">
      <CardHead icon="warning--alt" title="DT done in CPM, no SSV in UEP" id="sb-cpm-title">
        {switcher}
        <label className="sb-muted">
          <input type="checkbox" checked={showCounted} onChange={() => setShowCounted((v) => !v)} />
          {' '}Counted as sent ({formatNumber(d?.counted ?? 0)})
        </label>
        {actionError && <span className="sb-error">{actionError}</span>}
      </CardHead>
      <div className="sb-thead sb-cpm-row" role="row">
        <span>Site ID</span><span>Village code</span><span>Village</span><span>Province</span><span>DT done</span><span />
      </div>
      <div className="sb-scroll">
        {state.error && <CardError message={state.error} onRetry={load} />}
        {!d && !state.error && <SkeletonRows />}
        {rows.map((r) => (
          <div key={r.village_id} className="sb-row sb-cpm-row" role="row">
            <span className="sb-strong">{r.site_code}</span>
            <span className="sb-num">{r.village_code}</span>
            <span className="sb-fa">{r.village_name}</span>
            <span className="sb-fa">{r.province || '—'}</span>
            <span className="sb-muted"><GregorianDay value={r.dt_date} /></span>
            <span>
              {!r.counted ? <Tag tone="danger">No SSV</Tag> : canAct ? (
                <button type="button" className="uw-btn uw-btn-sm" onClick={() => sendAfterAll(r.village_id)}>Send to ICT after all</button>
              ) : <Tag>Counted as sent</Tag>}
            </span>
          </div>
        ))}
        {d?.mismatch?.length > 0 && (
          <>
            <div className="sb-thead" role="row"><span>In the Mojri tracker but not DT done ({formatNumber(d.mismatch.length)}), never sent</span></div>
            {d.mismatch.map((r) => (
              <div key={r.village_id} className="sb-row sb-cpm-row" role="row">
                <span className="sb-strong">{r.site_code}</span>
                <span className="sb-num">{r.village_code}</span>
                <span className="sb-fa">{r.village_name}</span>
                <span className="sb-fa">{r.province || '—'}</span>
                <span /><span><Tag tone="danger">Mismatch</Tag></span>
              </div>
            ))}
          </>
        )}
      </div>
    </article>
  )
}
