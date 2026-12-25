import { useCallback, useEffect, useId, useRef, useState } from 'react'
import Icon from '../../components/Icon'
import Glyph from '../../components/insights-kit/Glyph'
import SelectField from '../../components/insights-kit/SelectField'
import { usePopover } from '../../shell/usePopover'
import { chosenFilters, filterFieldsFor } from './listModel'

/** A filter with few choices: all of them in sight, one press each. */
function Pills({ field, options, value = '', onChange }) {
  const id = useId()
  return (
    <div className="xp-pills" role="group" aria-labelledby={id} data-half={field.isShort || undefined}>
      <b id={id}>{field.label}</b>
      <div>
        {[{ value: '', label: 'All' }, ...field.choices(options)].map((o) => (
          <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
        ))}
      </div>
    </div>
  )
}

/** A filter with many choices: a field that opens its list. */
function Picker({ field, options, value, onChange }) {
  return (
    <div className="xp-pills">
      <b aria-hidden="true">{field.label}</b>
      <SelectField label={field.label} changed={Boolean(value)} value={value || ''} options={[{ value: '', label: field.all }, ...field.choices(options)]} onChange={onChange} />
    </div>
  )
}

const LATE = { label: 'Time', isShort: true, choices: () => [{ value: 'true', label: 'Late only' }] }

function Panel({ id, options, filters, fields, count, canClear, onChange, onClear, onClose, openerRef }) {
  const ref = usePopover(onClose, openerRef)
  const filterProps = (field) => ({ field, options, value: filters[field.key], onChange: (value) => onChange(field.key, value) })
  return (
    <div ref={ref} id={id} className="xp-filter-card" role="dialog" aria-label="Filters">
      {fields.filter((f) => !f.isLong).map((f) => <Pills key={f.key} {...filterProps(f)} />)}
      <Pills {...filterProps({ ...LATE, key: 'late' })} />
      <div className="xp-pickers">{fields.filter((f) => f.isLong).map((f) => <Picker key={f.key} {...filterProps(f)} />)}</div>
      <footer>
        <span>{count}</span>
        <button type="button" className="ik-second-button" disabled={!canClear} onClick={onClear}>Clear all</button>
        <button type="button" className="ik-main-button" onClick={onClose}>Done</button>
      </footer>
    </div>
  )
}

/** All filters of the list in one menu. The button says what is chosen, so a
 * filter is never on without being seen; a choice works at once. */
export default function ListFilters({ options, filters, isContractor, isFiltered, count, onChange, onClear }) {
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
  const chosen = chosenFilters(filters, options)
  const words = chosen.join(', ')
  return (
    <div className="ik-filters" role="group" aria-label="Filters">
      <div ref={boxRef} className="xp-filter">
        <button ref={buttonRef} type="button" className={`xp-filter-button${chosen.length ? ' is-set' : ''}`} title={words || undefined}
          aria-label={words ? `Filters: ${words}` : 'Filters'} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
          <Icon name="filter" size={18} />
          <span>{words || 'Filters'}</span>
          {chosen.length > 1 && <em>{chosen.length}</em>}
          <Glyph name="chevron" size={18} />
        </button>
        {open && <Panel id={id} options={options} filters={filters} fields={filterFieldsFor(isContractor)} count={count} canClear={isFiltered}
          onChange={onChange} onClear={onClear} onClose={close} openerRef={buttonRef} />}
      </div>
      {isFiltered && (
        <button type="button" className="ik-clear" aria-label="Clear search and filters" title="Clear search and filters" onClick={onClear}>
          <Glyph name="close" size={18} />
        </button>
      )}
    </div>
  )
}
