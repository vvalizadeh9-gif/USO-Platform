import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../../components/Icon'
import Glyph from '../../../components/insights-kit/Glyph'
import { fmtCount } from '../../../components/insights-kit/format'
import { clockOfMoment } from '../../../lib/dayWords'
import { siteRecordPath } from '../../../lib/explorerLinks'
import { provinceName } from '../../../lib/provinceNames'
import { daysOf, itemWords, listWords } from './board'

/**
 * Everything that was done, newest first, with the day above its lines. New
 * work is counted, and comes in only when asked for.
 *
 * @param {{ feed: object, view: object, many: boolean, chip: string, onClear: () => void, onNews: () => Promise<void>,
 *   onExport?: () => void, exporting: boolean }} props
 *   many: more than one day; chip: what the list is narrowed to, '' when it is not.
 */
export default function DidList({ feed, view, many, chip, onClear, onNews, onExport, exporting }) {
  const { data, error, pending } = feed
  const titleRef = useRef(null)
  const scrollRef = useRef(null)
  const question = JSON.stringify(view)
  const toTop = () => { if (scrollRef.current) scrollRef.current.scrollTop = 0 }
  useEffect(toTop, [question])
  const act = (go) => async () => {
    titleRef.current?.focus({ preventScroll: true })
    await go()
    toTop()
  }
  const label = exporting ? 'Preparing the list' : 'Export this list'
  return (
    <section className="ik-card ax-list" aria-label="What they did">
      <header>
        <div><h2 ref={titleRef} tabIndex={-1}>What they did</h2><p>{data ? listWords(view.tab, data.counts) : ' '}</p></div>
        {onExport && <button type="button" className="ik-icon-button" aria-label={label} title={label} aria-busy={exporting} disabled={!data?.items.length} onClick={exporting ? undefined : onExport}><Icon name="download" size={18} /></button>}
      </header>
      {chip && <button type="button" className="ik-chip" aria-label={`${chip}. Show everything`} title="Show everything" onClick={act(onClear)}><span>{chip}</span><Glyph name="close" size={14} /></button>}
      {pending > 0 && <button type="button" className="act-news" onClick={act(onNews)}>{fmtCount(pending)} new, show</button>}
      <div ref={scrollRef} className="ax-scroll" tabIndex={0} role="group" aria-label="Activities, scrolls" aria-busy={feed.loading}>
        {error
          ? <p className="ax-none" role="alert">The list did not load. <button type="button" className="act-again" onClick={feed.refresh}>Try again</button></p>
          : <Items feed={feed} question={question} many={many} />}
      </div>
    </section>
  )
}

function Items({ feed: { data, fresh, loading, more }, question, many }) {
  if (!data) return loading && <p className="ax-none" role="status">Loading…</p>
  if (!data.items.length) return <p className="ax-none">Nothing in these days.</p>
  return (
    <>
      {daysOf(data.items).map(({ day, name, shamsi, list }) => (
        <section key={day} aria-label={name}>
          {many && <h3>{name}<small>{shamsi}</small></h3>}
          <ul>{list.map((item) => <Entry key={`${question} ${item.key}`} item={item} fresh={fresh.has(item.key)} />)}</ul>
        </section>
      ))}
      {data.has_more && <button type="button" className="ik-second-button" onClick={more}>Show more</button>}
    </>
  )
}

/** A drive test opens its site; a filing or an answer opens in place. */
function Entry({ item, fresh }) {
  const [open, setOpen] = useState(false)
  const { what, did, look } = itemWords(item)
  const line = (
    <>
      <i /><span><b>{what}</b> {did}<small>{item.contractor}, {provinceName(item.province)}</small></span>
      <time dateTime={item.at}>{clockOfMoment(item.at)}</time>
    </>
  )
  return (
    <li className={`is-${look}${fresh ? ' is-fresh' : ''}`}>
      {item.type === 'dt'
        ? <Link className="ax-entry" to={siteRecordPath(item.work_item_id)}>{line}</Link>
        : <button type="button" className="ax-entry" aria-expanded={open} onClick={() => setOpen(!open)}>{line}</button>}
      {open && (
        <div className="act-villages">
          <span>{item.letter ? `Letter ${item.letter}` : 'No letter number'}{item.by && `, recorded by ${item.by}`}</span>
          {item.villages.map((v) => <Link key={v.id} to={siteRecordPath(v.work_item_id, v.code)}>{v.code ?? 'No village ID'}</Link>)}
        </div>
      )}
    </li>
  )
}
