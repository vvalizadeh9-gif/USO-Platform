import { useId, useRef } from 'react'

/**
 * A card with views of one subject as tabs (UEP-122). Only this card changes
 * when a tab is pressed. With one view its name is only text.
 *
 * @param {{ heading: string, tabs: { key: string, name: string, count?: string }[], tab: string,
 *   onTab: (key: string) => void, beside?: React.ReactNode, area: string, children: React.ReactNode }} props
 *   heading: the card's name for a screen reader; beside: at the right of the tabs.
 */
export default function TabCard({ heading, tabs, tab, onTab, beside, area, children }) {
  const id = useId()
  const listRef = useRef(null)
  const onKeyDown = (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!by) return
    e.preventDefault() // else the page also steps the month
    const next = tabs[(tabs.findIndex(({ key }) => key === tab) + by + tabs.length) % tabs.length]
    onTab(next.key)
    listRef.current.querySelector(`[data-tab='${next.key}']`)?.focus()
  }
  const only = tabs.length === 1
  return (
    <section className={`ik-card db-${area}`} aria-labelledby={`${id}h`}>
      <h2 id={`${id}h`} className="sr-only">{heading}</h2>
      <header>
        {only ? <p className="db-only">{tabs[0].name}</p> : (
          <div ref={listRef} className="db-tabs" role="tablist" aria-labelledby={`${id}h`} onKeyDown={onKeyDown}>
            {tabs.map(({ key, name, count }) => (
              <button key={key} type="button" role="tab" id={`${id}${key}`} data-tab={key} aria-selected={key === tab} aria-controls={`${id}p`} tabIndex={key === tab ? 0 : -1} onClick={() => onTab(key)}>
                {name}{count != null && <> <span>{count}</span></>}
              </button>
            ))}
          </div>
        )}
        {beside}
      </header>
      <div id={`${id}p`} className="db-view" role={only ? undefined : 'tabpanel'} aria-labelledby={only ? undefined : `${id}${tab}`}>{children}</div>
    </section>
  )
}
