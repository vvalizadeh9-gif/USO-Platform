// The date chip: the range on show, and a small menu for Total or a custom
// From / To. Gregorian, Asia/Tehran.
import { useState } from 'react'
import Icon from '../../../components/Icon'

export default function PeriodChip({ text, from, to, onApply }) {
  const [open, setOpen] = useState(false)
  const [custom, setCustom] = useState(Boolean(from))
  const [draft, setDraft] = useState({ from: from ?? '', to: to ?? '' })
  const valid = draft.from && draft.to && draft.from <= draft.to
  const close = () => setOpen(false)
  return (
    <div className="rk-chip-wrap">
      <button type="button" className="rk-chip" aria-expanded={open} aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}>
        <Icon name="calendar" size={16} />
        <span className="tnum">{text}</span>
      </button>
      {open && (
        <div className="rk-menu" role="dialog" aria-label="Period" onKeyDown={(e) => e.key === 'Escape' && close()}>
          <div className="rk-seg" role="group" aria-label="Period">
            <button type="button" aria-pressed={!custom} onClick={() => { setCustom(false); onApply(null, null); close() }}>Total</button>
            <button type="button" aria-pressed={custom} onClick={() => setCustom(true)}>Custom</button>
          </div>
          {custom && (
            <>
              <label>From
                <input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
              </label>
              <label>To
                <input type="date" value={draft.to} aria-invalid={draft.from && draft.to && !valid ? 'true' : undefined}
                  onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
              </label>
              <button type="button" className="rk-apply" disabled={!valid}
                onClick={() => { onApply(draft.from, draft.to); close() }}>
                Apply
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
