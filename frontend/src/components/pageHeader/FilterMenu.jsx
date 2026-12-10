import { useId, useLayoutEffect, useRef, useState } from 'react'
import Icon from '../Icon'
import { usePopover } from '../../shell/usePopover'

/**
 * The page header's one filter button (UEP-47 §3): a filter icon and the
 * scope summary ("1405 · Villages · All provinces"), which truncates and
 * keeps its full text in `title`. It opens a popover with one pill group
 * per filter; a pill applies at once, Reset restores the defaults.
 */
export default function FilterMenu({ summary, groups, onReset }) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef(null)
  const textRef = useRef(null)
  const panelId = useId()
  const [fullText, setFullText] = useState('')
  useLayoutEffect(() => setFullText(textRef.current?.textContent ?? ''), [summary])

  return (
    <div className="uep-ph-filter-slot">
      <button
        ref={buttonRef}
        type="button"
        className={`uep-ph-filter${open ? ' is-open' : ''}`}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-haspopup="dialog"
        title={fullText}
        aria-label={`Filters: ${fullText}`}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="filter" size={16} />
        <span className="uep-ph-filter-text" ref={textRef}>{summary}</span>
        <Icon name="chevron--down" size={16} className="uep-ph-chev" />
      </button>
      {open && (
        <FilterPanel id={panelId} groups={groups} onReset={onReset} onClose={() => setOpen(false)} openerRef={buttonRef} />
      )}
    </div>
  )
}

function FilterPanel({ id, groups, onReset, onClose, openerRef }) {
  const ref = usePopover(onClose, openerRef)
  return (
    <>
      <div className="uep-backdrop uep-backdrop--clear" onClick={onClose} aria-hidden="true" />
      <div ref={ref} id={id} className="uep-ph-pop uep-ph-filters" role="dialog" aria-label="Filters">
        <div className="uep-ph-filters-head">
          <h2>Filters</h2>
          {onReset && <button type="button" className="uep-ph-reset" onClick={onReset}>Reset</button>}
        </div>
        {groups.map((g) => <PillGroup key={g.id} group={g} />)}
      </div>
    </>
  )
}

function PillGroup({ group }) {
  const labelId = useId()
  return (
    <div className="uep-ph-group">
      <div className="uep-ph-group-label" id={labelId}>{group.label}</div>
      <div className="uep-ph-pills" role="group" aria-labelledby={labelId}>
        {group.options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            className="uep-ph-pill"
            aria-pressed={o.value === group.value}
            onClick={() => group.onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}
