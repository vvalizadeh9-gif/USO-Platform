import { useState } from 'react'
import api from '../../api/client'
import { AlertCircle, History } from '../../components/carbon'
import Select from '../../components/Select'
import { useToast } from '../../context/ToastContext'
import { formatNumber } from '../../lib/numbers'
import { figure } from './figures'
import { MAX_COMMITTED, parseCount } from './planForm'
import { canAskRevision, revisionRows } from './revision'

/** Why a contractor may ask for an approved number to change. Same values as
 * the server's REVISION_REASONS; OTHER needs a comment. */
const REASONS = [
  { value: 'SITES_BLOCKED', label: 'Sites blocked' },
  { value: 'SCOPE_CHANGE', label: 'Scope change' },
  { value: 'PERMITS', label: 'Permits' },
  { value: 'OTHER', label: 'Other' },
]

/**
 * The running month's approved numbers, and the way to ask for a change.
 *
 * Offered only for a stream with an approved PIP in force, and only while the
 * server says the revision window is open (until the end of day 15). The
 * server refuses a request outside it either way.
 */
export default function RevisionBlock({ running, onChanged, onHistory }) {
  return (
    <div className="cp-revisions">
      {revisionRows(running).map((r) => (
        <RevisionRow key={r.stream.key} stream={r.stream} planning={r.planning} onChanged={onChanged} onHistory={() => onHistory(r.stream.key)} />
      ))}
    </div>
  )
}

function RevisionRow({ stream, planning, onChanged, onHistory }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [count, setCount] = useState('')
  const [reason, setReason] = useState('')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)

  const pending = planning.status === 'RevisionRequested'
  const returned = planning.status === 'RevisionReturned'
  const canAsk = canAskRevision(planning)

  async function send() {
    const value = parseCount(count)
    if (value == null) {
      toast.error('Enter the new number', `A whole number between 0 and ${MAX_COMMITTED}.`)
      return
    }
    if (!reason) {
      toast.error('Pick a reason', 'Say why the number needs to change.')
      return
    }
    if (reason === 'OTHER' && !comment.trim()) {
      toast.error('Add a comment', '“Other” needs a short explanation for the PM.')
      return
    }
    setBusy(true)
    try {
      await api.post('/pip/my/revision-request', {
        year: planning.shamsi_year,
        month: planning.shamsi_month,
        stream: stream.key,
        committed_count: value,
        reason,
        comment: comment.trim() || undefined,
      })
      toast.success('Revision requested', `${formatNumber(planning.in_force_count)} stays in force until the PM decides.`)
      setOpen(false)
      onChanged?.()
    } catch (err) {
      toast.error(`Could not request a ${stream.name} revision`, err.response?.data?.detail || 'Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div data-revision={stream.key} style={{ marginTop: 12 }}>
      <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
        <span style={{ minWidth: 90, fontWeight: 600 }}>{stream.name}</span>
        <span className="tnum" style={{ fontFamily: 'var(--uep-font-sans)', fontSize: 20, fontWeight: 700 }}>
          {figure(planning.in_force_count)}
        </span>
        {planning.in_force_version && <span className="pill pill-dim">v{planning.in_force_version}</span>}
        {pending && (
          <span className="pill pill-violet">
            Revision to {planning.committed_count} requested · {planning.in_force_count} stays in force
          </span>
        )}
        <div className="spacer" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={onHistory} aria-label={`${stream.name} revision history`}>
          <History size={13} /> History
        </button>
        {canAsk && !open && (
          <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
            Request revision
          </button>
        )}
      </div>

      {returned && planning.return_comment && (
        <div className="pip-note" role="status">
          <div className="pip-note-who">
            <AlertCircle size={14} />
            {planning.returned_by ? `${planning.returned_by}, PM` : 'The PM'} kept {planning.in_force_count}
          </div>
          <div className="pip-note-msg">{planning.return_comment}</div>
        </div>
      )}

      {open && (
        <div className="row wrap" style={{ gap: 10, marginTop: 10, alignItems: 'flex-end' }}>
          <label className="pip-entry-field" style={{ gap: 4 }}>
            <span className="pip-lbl">New {stream.name} PIP</span>
            <input
              className="input tnum"
              type="number"
              min="0"
              max={MAX_COMMITTED}
              step="1"
              inputMode="numeric"
              style={{ width: 110 }}
              value={count}
              disabled={busy}
              onChange={(e) => setCount(e.target.value)}
            />
          </label>
          <label className="pip-entry-field" style={{ gap: 4 }}>
            <span className="pip-lbl">Reason</span>
            <Select value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)}>
              <option value="">Choose…</option>
              {REASONS.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </Select>
          </label>
          <label className="pip-entry-field" style={{ gap: 4, flex: 1, minWidth: 180 }}>
            <span className="pip-lbl">Comment{reason === 'OTHER' ? '' : ' (optional)'}</span>
            <input className="input" value={comment} disabled={busy} maxLength={1000} onChange={(e) => setComment(e.target.value)} />
          </label>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={send}>
            Send to PM
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      )}
    </div>
  )
}
