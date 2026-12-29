import { STATES, changeName, typeName, valuesOf } from './model'

const TONES = { added: 'is-added', removed: 'is-removed' }

/** The value before and after; what came has no before, what went has no after. */
function fromTo(change) {
  if (change.kind === 'added') return [null, typeName(change.type)]
  if (change.kind === 'removed') return [typeName(change.type), null]
  if (change.kind === 'moved') return ['Another site', change.site_code]
  return valuesOf(change)
}

function OneLine({ change, notes }) {
  const [from, to] = fromTo(change)
  return (
    <li>
      <span className={TONES[change.kind]}>{changeName(change)}</span>
      <span>{from ?? <span className="sr-only">Not there before</span>}</span>
      <span>{to ?? <span className="sr-only">Not there now</span>}</span>
      {notes && change.note && <small>{change.note}</small>}
    </li>
  )
}

/** Everything that changed on one place, a line for each. `notes`: with the reason. */
export const ChangeLines = ({ changes, notes = false }) => <ul className="wc-lines">{changes.map((c) => <OneLine key={`${c.kind}${c.field}`} change={c} notes={notes} />)}</ul>

const SILENT = ['taken', 'outside']
/** What needs saying about the changes: only where UEP did not simply take them over. */
export const statesOf = (changes) => [...new Set(changes.map((c) => c.state))].filter((s) => !SILENT.includes(s)).map((s) => STATES[s])
export const States = ({ changes }) => statesOf(changes).map((words) => <span key={words} className="wc-state">{words}</span>)
