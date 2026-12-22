import { useCallback, useRef, useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import Popover from '../../../components/work-kit/Popover'
import TickBox from '../../../components/work-kit/TickBox'
import { Fa } from '../cells'

/** The villages of a ready site, one by one: which of them go in this batch.
 * One without an SSV report cannot go. */
function VillageTicks({ site, ticked, readOnly, onToggle }) {
  return (
    <ul className="dta-ticks" aria-label={`Villages of ${site.site_code}`}>
      {site.villages.map((v) => (
        <li key={v.id}>
          {!readOnly && <TickBox label={`Village ${v.code}`} checked={v.ssv && ticked.has(v.id)} disabled={!v.ssv} onChange={() => onToggle(v.id)} />}
          <span className="dta-two"><b><Fa>{v.name}</Fa></b><small>Village {v.code}</small></span>
          {!v.ssv && <span className="dta-chip is-bad">No SSV</span>}
        </li>
      ))}
    </ul>
  )
}

/** "2 of 3" in the list, which opens the site's villages: those chosen, or
 * those that can go while none is. */
export default function VillagePicker({ site, ticked, readOnly, onToggle }) {
  const ref = useRef(null)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const onKeyDown = (e) => {
    if (e.key !== 'Escape' || !open) return
    e.stopPropagation()
    close()
    ref.current?.focus()
  }
  const ready = site.villages.filter((v) => v.ssv)
  const chosen = ready.filter((v) => ticked.has(v.id)).length
  return (
    <span onKeyDown={onKeyDown} onClick={(e) => e.stopPropagation()} role="presentation">
      <button ref={ref} type="button" className="dta-code dta-open-villages" aria-expanded={open} aria-haspopup="dialog"
        aria-label={`Villages of ${site.site_code}, ${chosen} of ${site.villages_total} chosen`} onClick={() => setOpen(!open)}>
        {chosen || ready.length} of {site.villages_total}<Glyph name="chevron" size={14} />
      </button>
      {open && (
        <Popover anchorRef={ref} onClose={close} className="dta-pop">
          <VillageTicks site={site} ticked={ticked} readOnly={readOnly} onToggle={onToggle} />
        </Popover>
      )}
    </span>
  )
}
