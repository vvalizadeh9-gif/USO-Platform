import { useEffect, useRef, useState } from 'react'
import { Choose } from '../kit/Controls'
import { RoundButton } from '../kit/Heads'
import Symbol from '../kit/Symbol'
import { useLayers } from '../shell/history'
import Sheet from '../shell/Sheet'

/**
 * @typedef {object} Field one filter of a list or a report
 * @property {string} key @property {string} label
 * @property {string} value       now; '' is everything
 * @property {string} [normal]    what it is without a choice, '' when absent
 * @property {boolean} [alone]    choosing it clears the other fields that stand alone
 * @property {{ value: string, label: string }[]} options
 */
const normalOf = (field) => field.normal ?? ''
const isSet = (field) => field.value !== normalOf(field)

/** Opens the sheet; a dot says that something is chosen. @param {{ fields: Field[] }} props */
export function FilterButton({ fields }) {
  const { openSheet } = useLayers(), count = fields.filter(isSet).length
  return <RoundButton line="filter" label={count ? `Filters, ${count} on` : 'Filters'} hasMark={count > 0} onClick={() => openSheet({ name: 'filters' })} />
}

/** What is chosen, one button each; a press takes it away.
 * @param {{ fields: Field[], onChange: (changes: Record<string, string>) => void }} props */
export function ActiveFilters({ fields, onChange }) {
  const active = fields.filter(isSet)
  if (!active.length) return null
  return (
    <div className="pn-active" role="group" aria-label="Filters that are on">
      {active.map((field) => {
        const word = field.options.find(({ value }) => value === field.value)?.label ?? field.value
        return (
          <button key={field.key} type="button" aria-label={`${field.label}: ${word}. Remove`} onClick={() => onChange({ [field.key]: normalOf(field) })}>
            <span dir="auto">{word}</span><Symbol name="close" size={14} />
          </button>
        )
      })}
      {active.length > 1 && <button type="button" className="is-all" onClick={() => onChange(Object.fromEntries(active.map((f) => [f.key, normalOf(f)])))}>Clear all</button>}
    </div>
  )
}

/** The choices are applied together when the sheet closes, however it closes:
 * its entry leaves the history first, and the page under it is the one that
 * changes. */
function FilterSheet({ fields, onChange, children }) {
  const { close } = useLayers()
  const [draft, setDraft] = useState({})
  const last = useRef({ draft, onChange })
  last.current = { draft, onChange }
  useEffect(() => () => {
    const { draft: chosen, onChange: apply } = last.current
    if (Object.keys(chosen).length) apply(chosen)
  }, [])
  const shown = fields.map((field) => ({ ...field, value: draft[field.key] ?? field.value }))
  const clear = () => setDraft(Object.fromEntries(fields.map((field) => [field.key, normalOf(field)])))
  const choose = (field, value) => {
    const others = field.alone ? fields.filter((other) => other.alone && other !== field).map((other) => [other.key, normalOf(other)]) : []
    setDraft((old) => ({ ...old, ...Object.fromEntries(others), [field.key]: value }))
  }
  return (
    <Sheet title="Show">
      {children}
      <div className="pn-chooses">
        {shown.map(({ key, label, value, options }, i) => <Choose key={key} label={label} value={value} options={options} onChange={(next) => choose(fields[i], next)} />)}
      </div>
      <div className="pn-two">
        <button type="button" className="pn-main" onClick={close}>Show</button>
        <button type="button" className="pn-second" disabled={!shown.some(isSet)} onClick={clear}>Clear</button>
      </div>
    </Sheet>
  )
}

/** The sheet of a page's filters, while it is open.
 * @param {{ fields: Field[], onChange: (changes: Record<string, string>) => void, children?: React.ReactNode }} props */
export default function Filters(props) {
  const { sheet } = useLayers()
  return sheet?.name === 'filters' ? <FilterSheet {...props} /> : null
}
