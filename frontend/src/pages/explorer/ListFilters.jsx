import { useCallback, useEffect, useId, useRef, useState } from 'react'
import Icon from '../../components/Icon'
import Glyph from '../../components/insights-kit/Glyph'
import { usePopover } from '../../shell/usePopover'
import { chosenFilters, filterFieldsFor } from './listModel'

/** A list this long gets a field to find a name in. */
const FIND_FROM = 9

/** The first step: the categories, each with what is chosen in it. */
function Categories({ fields, hasLate, options, filters, onOpen, onChange }) {
  return (
    <ul className="xp-menu">
      {fields.map((field) => {
        const value = filters[field.key]
        const chosen = value ? field.choices(options).find((c) => c.value === value)?.label ?? 'Chosen' : ''
        return (
          <li key={field.key}>
            <button type="button" data-key={field.key} aria-label={`${field.label}: ${chosen || field.none || 'All'}`} onClick={() => onOpen(field.key)}>
              <span>{field.label}</span>
              <em>{chosen || field.none || 'All'}</em>
              <Glyph name="chevron" size={14} />
            </button>
          </li>
        )
      })}
      {hasLate && <li>
        <button type="button" role="switch" aria-checked={Boolean(filters.late)} onClick={() => onChange('late', filters.late ? '' : 'true')}>
          <span>Late only</span>
          <i aria-hidden="true" />
        </button>
      </li>}
    </ul>
  )
}

/** The second step: the list of one category. One press chooses and goes back. */
function Choices({ field, options, value = '', onPick, onBack }) {
  const [find, setFind] = useState('')
  const all = field.choices(options)
  const words = find.trim().toLowerCase()
  const shown = [{ value: '', label: field.all }, ...all].filter((o) => !words || String(o.label).toLowerCase().includes(words))
  return (
    <>
      <button type="button" className="xp-back" aria-label="Back to all filters" onClick={onBack}>
        <Glyph name="chevron" size={14} />
        <b>{field.label}</b>
      </button>
      {all.length >= FIND_FROM && (
        <input className="xp-find" type="search" aria-label={`Find in ${field.label}`} placeholder="Find" value={find} onChange={(e) => setFind(e.target.value)} />
      )}
      <ul className="xp-menu" aria-label={field.label}>
        {shown.map((o) => (
          <li key={o.value}>
            <button type="button" aria-pressed={o.value === value} onClick={() => onPick(o.value)}>
              {o.icon && <Glyph name={o.icon} />}
              <span>{o.label}</span>
              <i aria-hidden="true" />
            </button>
          </li>
        ))}
        {!shown.length && <li className="xp-none">No match</li>}
      </ul>
    </>
  )
}

function Panel({ id, options, filters, fields, hasLate, count, canClear, onChange, onClear, onClose, openerRef }) {
  const ref = usePopover(onClose, openerRef)
  const [at, setAt] = useState(null)
  const from = useRef(null)
  const field = fields.find((f) => f.key === at)
  const back = () => setAt(null)
  // The keyboard goes with the step: into a list, and back to its category.
  useEffect(() => {
    if (at) {
      from.current = at
      ref.current.querySelector("[aria-pressed='true'], .xp-back")?.focus()
    } else if (from.current) ref.current.querySelector(`[data-key='${from.current}']`)?.focus()
  }, [at, ref])
  return (
    <div ref={ref} id={id} className="xp-filter-card" role="dialog" aria-label="Filters">
      {field
        ? <Choices key={field.key} field={field} options={options} value={filters[field.key]} onBack={back} onPick={(value) => { onChange(field.key, value); back() }} />
        : <Categories fields={fields} hasLate={hasLate} options={options} filters={filters} onOpen={setAt} onChange={onChange} />}
      <footer>
        <span>{count}</span>
        <button type="button" className="ik-second-button" disabled={!canClear} onClick={onClear}>Clear all</button>
        <button type="button" className="ik-main-button" onClick={onClose}>Done</button>
      </footer>
    </div>
  )
}

/** All filters of the list in one menu. The button says what is chosen, so a
 * filter is never on without being seen; a choice works at once.
 * `hint`: what the page shows without a choice (its year), always on the button.
 * A field's `none` is that value in the menu, where others say "All". */
export default function ListFilters({ options, filters, isContractor, isFiltered, count, onChange, onClear, fields = filterFieldsFor(isContractor), hasLate = true, hint = '', clearLabel = 'Clear search and filters' }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const boxRef = useRef(null)
  const buttonRef = useRef(null)
  const close = useCallback(() => setOpen(false), [])
  useEffect(() => {
    if (!open) return undefined
    const outside = (e) => { if (!boxRef.current?.contains(e.target)) close() }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open, close])
  const chosen = chosenFilters(filters, options, fields)
  const words = [hint, ...chosen].filter(Boolean).join(', ')
  return (
    <div className="ik-filters" role="group" aria-label="Filters">
      <div ref={boxRef} className="xp-filter">
        <button ref={buttonRef} type="button" className={`xp-filter-button${chosen.length ? ' is-set' : ''}`} title={words || undefined}
          aria-label={words ? `Filters: ${words}` : 'Filters'} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
          <Icon name="filter" size={14} />
          <span>{chosen.length ? words : 'Filters'}</span>
          {hint && !chosen.length && <small>{hint}</small>}
          {chosen.length > 1 && <em>{chosen.length}</em>}
          <Glyph name="chevron" size={14} />
        </button>
        {open && <Panel id={id} options={options} filters={filters} fields={fields} hasLate={hasLate} count={count} canClear={isFiltered}
          onChange={onChange} onClear={onClear} onClose={close} openerRef={buttonRef} />}
      </div>
      {isFiltered && (
        <button type="button" className="ik-clear" aria-label={clearLabel} title={clearLabel} onClick={onClear}>
          <Glyph name="close" size={14} />
        </button>
      )}
    </div>
  )
}
