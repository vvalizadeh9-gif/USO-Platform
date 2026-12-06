// A Status count that downloads the villages (or sites) it counts: the
// ExportNumber pattern (dotted underline, accent tint and download icon on
// hover, same classes) pointed at /kpi/status/drill.xlsx, whose rows are
// exactly the list the number was counted from. A zero is a plain number:
// an empty spreadsheet answers nothing.
import { useState } from 'react'
import api from '../../../api/client'
import { Download } from '../../../components/carbon'
import { useToast } from '../../../context/ToastContext'
import { describeBlobError, filenameFrom, saveBlob } from '../../../lib/download'
import { formatNumber } from '../../../lib/numbers'
import { exportAria } from './statusModel'

/**
 * `params` is the drill query without `unit`; `box` and `item` only word the
 * label ("Export ICT · Waiting – 95 villages to Excel"). Without `enabled`
 * (a reader who may not export) it is the plain number.
 */
export default function ExportCount({ value, box, item, params, unit = 'villages', enabled = true, className = '' }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  if (!value || !enabled) return <span className={`tnum ${className}`.trim()}>{formatNumber(value)}</span>

  const label = exportAria(box, item, value, unit)

  async function run(event) {
    event.stopPropagation()
    setBusy(true)
    try {
      const res = await api.get('/kpi/status/drill.xlsx', { params: { ...params, unit }, responseType: 'blob' })
      saveBlob(res.data, filenameFrom(res.headers, 'UEP-status.xlsx'))
    } catch (err) {
      toast.error('Export failed', await describeBlobError(err, 'Could not export these rows.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      className={`export-number ${className}`.trim()}
      aria-label={label}
      title={label}
      aria-busy={busy || undefined}
      disabled={busy}
      onClick={run}
    >
      <span className="tnum">{formatNumber(value)}</span>
      <span className="export-number-icon" aria-hidden="true">
        {busy ? <span className="spinner" /> : <Download size={14} />}
      </span>
    </button>
  )
}
