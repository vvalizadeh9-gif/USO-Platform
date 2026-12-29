import Glyph from '../../../../components/insights-kit/Glyph'
import { STATES, changeName, typeName, valuesOf } from './model'

const TONES = { added: 'is-added', removed: 'is-removed' }

function Value({ change }) {
  if (change.kind === 'added' || change.kind === 'removed') return typeName(change.type)
  if (change.kind === 'moved') return 'From another site'
  const [from, to] = valuesOf(change)
  return <><em>{from}</em><Glyph name="arrow" size={12} /><span className="sr-only">became</span><b>{to}</b></>
}

/** Everything that changed on one place, a line for each. `notes`: with the reason. */
export const ChangeLines = ({ changes, notes = false }) => (
  <ul className="wc-lines">
    {changes.map((c) => (
      <li key={`${c.kind}${c.field}`}>
        <span className={TONES[c.kind]}>{changeName(c)}</span>
        <span><Value change={c} />{notes && c.note && <small>{c.note}</small>}</span>
      </li>
    ))}
  </ul>
)

const SILENT = ['taken', 'outside']
/** What needs saying about the changes: only where UEP did not simply take them over. */
export const statesOf = (changes) => [...new Set(changes.map((c) => c.state))].filter((s) => !SILENT.includes(s)).map((s) => STATES[s])
export const States = ({ changes }) => statesOf(changes).map((words) => <span key={words} className="wc-state">{words}</span>)
