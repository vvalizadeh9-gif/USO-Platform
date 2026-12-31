import { createContext, useContext, useLayoutEffect, useRef } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import SelectField from '../../components/insights-kit/SelectField'
import GlidingTabs from '../../components/work-kit/GlidingTabs'

/** What DtAppPage was given for its list. @type {React.Context<{ views?: object, filters?: object, flag?: object }>} */
export const ListHeadContext = createContext({})

/** A view that was just chosen draws its tabs anew: they keep the keyboard. */
let isChosenNow = false

function Tabs({ views, ready }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    if (!isChosenNow) return
    ref.current.querySelector("[aria-pressed='true']")?.focus()
    if (ready) isChosenNow = false
  }, [ready, views.value])
  const onChange = (value) => {
    isChosenNow = value !== views.value
    views.onChange(value)
  }
  return <div ref={ref}><GlidingTabs look="line" label="Show" {...views} onChange={onChange} /></div>
}

/** "N late": shows only those, and pressing it again shows all. */
function LateFlag({ count, words = 'late', on, onToggle }) {
  const text = `${count} ${words}`
  return <button type="button" className="dta-late" aria-pressed={on} aria-label={`Show only the ${text}`} onClick={onToggle}>{text}</button>
}

/** The first line of a list's card: its views as tabs, "N late" and its filters. They
 * stand on what they change, and `action` is a button beside the views; the top bar keeps the steps and the search. */
export default function ListHead({ ready = true, action, children }) {
  const { views, filters, flag } = useContext(ListHeadContext)
  const selects = (ready && filters?.selects) || []
  const canClear = ready && filters?.changed
  const isLate = ready && Boolean(flag?.count || flag?.on)
  if (!views && !isLate && !selects.length && !canClear && !action && !children) return null
  return (
    <div className="dta-views">
      {views && <Tabs views={views} ready={ready} />}
      {action}
      {(selects.length > 0 || canClear || isLate) && (
        <div className="dta-filters" role="group" aria-label="Filters">
          {isLate && <LateFlag {...flag} />}
          {selects.map((select) => <SelectField {...select} key={select.key} changed={Boolean(select.value)} />)}
          {canClear && <button type="button" className="ik-clear" aria-label="Clear all filters" title="Clear all filters" onClick={filters.onClear}><Glyph name="close" /></button>}
        </div>
      )}
      {children}
    </div>
  )
}
