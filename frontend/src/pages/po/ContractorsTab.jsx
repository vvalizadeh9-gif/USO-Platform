import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import Icon from '../../components/Icon'
import { reducedMotion } from '../../components/insights/motion'
import { CATEGORIES, percentText, termsFrom } from './model'

const COLUMNS = [...CATEGORIES, null]
const GLIDE = { duration: 240, easing: 'cubic-bezier(.23, 1, .32, 1)' }

/** A contractor glides from its old column to the new one. */
function useGlide(moved) {
  const boxRef = useRef(null), fromRef = useRef(null)
  const mark = (name) => { fromRef.current = { name, at: boxRef.current?.querySelector(`[data-name="${CSS.escape(name)}"]`)?.getBoundingClientRect() } }
  useLayoutEffect(() => {
    const from = fromRef.current
    fromRef.current = null
    const el = from?.at && boxRef.current?.querySelector(`[data-name="${CSS.escape(from.name)}"]`)
    if (!el?.animate) return
    el.scrollIntoView?.({ block: 'nearest' })
    if (reducedMotion()) return
    const to = el.getBoundingClientRect()
    const ghost = el.cloneNode(true)
    Object.assign(ghost.style, { position: 'fixed', zIndex: 50, left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, margin: 0, pointerEvents: 'none' })
    ghost.classList.add('is-moving')
    ghost.setAttribute('aria-hidden', 'true')
    el.parentElement.append(ghost)
    el.style.visibility = 'hidden'
    const run = ghost.animate([{ transform: `translate(${from.at.left - to.left}px, ${from.at.top - to.top}px)` }, { transform: 'none' }], GLIDE)
    const done = () => { ghost.remove(); el.style.visibility = '' }
    run.onfinish = done
    run.oncancel = done
  }, [moved])
  return { boxRef, mark }
}

/** The category of every contractor, set by hand. It is used in every new PO. */
export default function ContractorsTab({ data, contractors, onTerms }) {
  const [find, setFind] = useState('')
  const [name, setName] = useState('')
  const [category, setCategory] = useState('A')
  const [pasting, setPasting] = useState(false)
  const [text, setText] = useState('')
  const { boxRef, mark } = useGlide(contractors)
  const read = useMemo(() => termsFrom(text, data), [text, data])
  const names = Object.keys(contractors).filter((n) => n.toLowerCase().includes(find.trim().toLowerCase())).sort()
  const count = Object.keys(read).length
  const add = (e) => { e.preventDefault(); if (name.trim()) { onTerms({ [name.trim()]: { category } }); setName(''); setFind('') } }
  return (
    <>
      <section className="ik-card po-tools">
        <label className="po-find"><Icon name="search" size={16} /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a contractor" aria-label="Find a contractor" /></label>
        <form onSubmit={add}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New contractor" aria-label="New contractor" />
          <span className="po-cats" role="group" aria-label="Category of the new contractor">{CATEGORIES.map((c) => <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</button>)}</span>
          <button type="submit" className="ik-main-button" disabled={!name.trim()}><Icon name="plus" size={16} />Add</button>
        </form>
        <button type="button" className="ik-second-button" aria-expanded={pasting} onClick={() => setPasting(!pasting)}>Paste a list</button>
        {pasting && (
          <div className="po-paste">
            <textarea aria-label="Names and categories" value={text} onChange={(e) => setText(e.target.value)} placeholder={'One contractor on each line, with its category:\nAlfa Co, A'} spellCheck={false} />
            <div><button type="button" className="ik-main-button" disabled={!count} onClick={() => { onTerms(Object.fromEntries(Object.entries(read).map(([n, c]) => [n, { category: c }]))); setText(''); setPasting(false) }}>Set {count || ''} {count === 1 ? 'category' : 'categories'}</button></div>
          </div>
        )}
      </section>
      <div className="po-columns" ref={boxRef}>
        {COLUMNS.map((c) => {
          const own = names.filter((n) => contractors[n].category === c)
          return (
            <section key={c ?? 'none'} className={`ik-card po-column is-${c ?? 'none'}`} aria-label={c ? `Category ${c}` : 'No category yet'}>
              <header><strong>{c ?? '?'}</strong><div><h2>{c ? `Category ${c}` : 'No category yet'}</h2><p>{own.length} {own.length === 1 ? 'contractor' : 'contractors'}</p></div></header>
              <ul className="po-scroll">
                {own.map((n) => (
                  <li key={n} data-name={n}>
                    <b title={n}>{n}</b>
                    <span className="po-cats" role="group" aria-label={`Category of ${n}`}>{CATEGORIES.map((to) => <button key={to} type="button" aria-pressed={c === to} onClick={() => { if (c !== to) { mark(n); onTerms({ [n]: { category: to } }) } }}>{to}</button>)}</span>
                    <button type="button" className="po-bonus" aria-pressed={contractors[n].bonus} title={`Works without advance payment, +${percentText(data.bonus)}`} aria-label={`${n} works without advance payment`} onClick={() => onTerms({ [n]: { bonus: !contractors[n].bonus } })}>+{percentText(data.bonus)}</button>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
      <p className="po-foot">+{percentText(data.bonus)} is for a contractor who works without advance payment. Sites in Region 10 and Bushehr are always category A.</p>
    </>
  )
}
