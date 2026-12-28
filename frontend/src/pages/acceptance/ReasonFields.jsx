import { useId } from 'react'
import { FieldError } from '../../components/work-kit/Field'
import PickField from '../../components/work-kit/PickField'
import { ownerOptions } from './reasonModel'

const MOVES = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/** The authority's reasons, one press each. Keyboard as in a radio group. */
export function ReasonChoice({ reasons, value, onChange, error }) {
  const id = useId()
  const onKeyDown = (e) => {
    const all = [...e.currentTarget.children]
    const next = all[(all.indexOf(e.target) + MOVES[e.key] + all.length) % all.length]
    if (!next) return
    e.preventDefault()
    e.stopPropagation()
    next.focus()
    onChange(next.value)
  }
  const chosenAt = Math.max(0, reasons.findIndex((r) => r.code === value))
  return (
    <div className="wk-field wk-enter">
      <span className="wk-label" id={`${id}-label`}>Why rejected</span>
      <div className={`av-reasons${error ? ' is-wrong' : ''}`} role="radiogroup" aria-labelledby={`${id}-label`}
        aria-describedby={error ? `${id}-error` : undefined} onKeyDown={onKeyDown}>
        {reasons.map((reason, i) => (
          <button key={reason.code} type="button" role="radio" value={reason.code} tabIndex={i === chosenAt ? 0 : -1}
            aria-checked={reason.code === value} onClick={() => onChange(reason.code)}>
            {reason.label}
          </button>
        ))}
      </div>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  )
}

/** The owner that came with the reason; a list for whoever may choose one. */
export function OwnerChoice({ book, category, value, onChange, error }) {
  if (!category) return null
  return (
    <div className="wk-field wk-enter">
      <div className="av-owner">
        <span className="wk-label">Owner</span>
        {book.mayChooseOwner(category)
          ? <PickField bare label="Owner" value={value} onChange={onChange} options={ownerOptions(book)} placeholder="Pick an owner" error={error} />
          : <b>{book.ownerName(value)}</b>}
      </div>
      <FieldError>{error}</FieldError>
    </div>
  )
}

/** The reason and its owner side by side, two short lists for a form that has other fields too. */
export function ReasonPair({ book, category, owner, errors, onReason, onOwner }) {
  return (
    <div className="wk-pair wk-enter">
      <div data-field="reason">
        <PickField label="Why rejected" value={category} onChange={onReason} placeholder="Pick a reason" error={errors.category}
          options={book.reasons.map(({ code, label }) => ({ value: code, label }))} />
      </div>
      {category && (
        <div data-field="owner">
          {book.mayChooseOwner(category)
            ? <PickField label="Owner" value={owner} onChange={onOwner} options={ownerOptions(book)} placeholder="Pick an owner" error={errors.owner} />
            : <div className="wk-field"><span className="wk-label">Owner</span><b className="av-owner">{book.ownerName(owner)}</b></div>}
        </div>
      )}
    </div>
  )
}
