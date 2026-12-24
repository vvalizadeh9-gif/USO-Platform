import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatNumber } from '../../lib/numbers'
import useDebounced from '../../lib/useDebounced'
import { useKeptScroll } from '../shell/memory'
import { Bones, Empty, Trouble } from '../shell/States'
import Symbol from '../kit/Symbol'

const PAUSE_MS = 300

/** The words to look for; the list is asked once the typing rests.
 * `isFirst`: the person came here to type. */
export function Search({ value, onChange, label, placeholder, isFirst = false }) {
  const [text, setText] = useState(value)
  const settled = useDebounced(text, PAUSE_MS)
  const sent = useRef(value), tell = useRef(onChange)
  tell.current = onChange
  useEffect(() => {
    if (settled === sent.current) return
    sent.current = settled
    tell.current(settled)
  }, [settled])
  useEffect(() => {
    if (value === sent.current) return
    sent.current = value
    setText(value)
  }, [value])
  return (
    <label className="pn-find">
      <Symbol name="search" size={22} />
      <input type="search" value={text} onChange={(event) => setText(event.target.value)} aria-label={label} placeholder={placeholder}
        autoFocus={isFirst} maxLength={100} enterKeyHint="search" autoComplete="off" />
    </label>
  )
}

/**
 * @typedef {object} RowView what one row says
 * @property {string} key
 * @property {string} title @property {string} [note]
 * @property {string} [end] @property {string} [endNote]  at the right, above and below
 * @property {'good' | 'bad' | 'wait' | 'none'} [mark]
 * @property {boolean} [isLate] `end` in red
 * @property {string} [to] the site it opens
 * @property {string} [group] the heading it stands under
 */

/** @param {{ row: RowView }} props */
export function Row({ row }) {
  const inside = (
    <>
      <i className={`is-${row.mark ?? 'none'}`} aria-hidden="true" />
      <span><b dir="auto">{row.title}</b>{row.note && <small dir="auto">{row.note}</small>}</span>
      <span className="pn-end">
        {row.end && <small className={row.isLate ? 'pn-late' : undefined}>{row.end}</small>}
        {row.endNote && <small dir="auto">{row.endNote}</small>}
      </span>
      {row.to && <Symbol name="chevron" size={16} />}
    </>
  )
  return row.to ? <Link className="pn-row" to={row.to}>{inside}</Link> : <div className="pn-row">{inside}</div>
}

/** Rows under their headings: a new one where the group changes. */
function parted(rows) {
  const parts = []
  for (const row of rows) {
    if (!parts.length || parts.at(-1).group !== row.group) parts.push({ group: row.group, rows: [] })
    parts.at(-1).rows.push(row)
  }
  return parts
}

/** Asks for the next rows as their end comes near; it is a button too. */
export function More({ left, isLoading, error, onMore }) {
  const button = useRef(null), ask = useRef(onMore)
  ask.current = onMore
  useEffect(() => {
    if (!button.current || error || typeof IntersectionObserver !== 'function') return undefined
    const watch = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) ask.current() }, { rootMargin: '600px' })
    watch.observe(button.current)
    return () => watch.disconnect()
  }, [left, error])
  return (
    <button ref={button} type="button" className="pn-second pn-more" onClick={onMore} aria-busy={isLoading}>
      {error ? 'Try again' : isLoading ? 'Loading' : `Show more, ${formatNumber(left)} left`}
    </button>
  )
}

/**
 * The rows of any list of the phone, never cut without a word.
 * @param {{ list: ReturnType<typeof import('./usePages').usePages>, rowOf: (item: object) => RowView, label: string,
 *   headingOf?: (group: string) => React.ReactNode, empty?: string }} props
 */
export default function List({ list, rowOf, label, headingOf = (group) => group, empty = 'Try another word or filter.' }) {
  const scroll = useKeptScroll('list')
  if (!list.data) return list.error ? <Trouble error={list.error} onRetry={list.reload} /> : <Bones shape="rows" />
  const left = list.total - list.rows.length
  return (
    <div className="pn-body pn-rows" {...scroll} tabIndex={0} role="group" aria-label={label} aria-busy={list.loading}>
      {!list.rows.length && <Empty title="Nothing here">{empty}</Empty>}
      {parted(list.rows.map(rowOf)).map(({ group, rows }) => (
        <section key={group ?? ''}>
          {group != null && <h2 className="pn-group">{headingOf(group)}</h2>}
          <div className="pn-list">{rows.map((row) => <Row key={row.key} row={row} />)}</div>
        </section>
      ))}
      {left > 0 && <More left={left} isLoading={list.loading} error={list.error} onMore={list.more} />}
    </div>
  )
}
