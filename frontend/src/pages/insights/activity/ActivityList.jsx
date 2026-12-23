import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../../components/Icon'
import Glyph from '../../../components/insights-kit/Glyph'
import StatusIcon from '../../../components/insights-kit/StatusIcon'
import { fmtCount } from '../../../components/insights-kit/format'
import { siteRecordPath } from '../../../lib/explorerLinks'
import { provinceName } from '../../../lib/provinceNames'
import { byDay, clockOf, listSummary, lookOf, tagOf, titleOf } from './model'

/**
 * The activity list, always open beside the table: newest first, with the day
 * above its lines when the period has more than one.
 *
 * @param {{ feed: object, view: object, chip: string, onClear: () => void, onNews: () => Promise<void>,
 *   onExport?: () => void, exporting: boolean }} props
 *   chip: what the list is filtered to, '' when it is not.
 */
export default function ActivityList({ feed, view, chip, onClear, onNews, onExport, exporting }) {
  const { data, error, pending } = feed
  const id = useId()
  const titleRef = useRef(null)
  const scrollRef = useRef(null)
  const question = JSON.stringify(view)
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0 }, [question])

  const toTop = () => titleRef.current?.focus({ preventScroll: true })
  const clear = () => {
    onClear()
    toTop()
  }
  const showNews = async () => {
    toTop()
    await onNews()
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }

  return (
    <section className="ik-card is-feed" aria-labelledby={id}>
      <header>
        <div>
          <h2 id={id} ref={titleRef} tabIndex={-1}>Activity list</h2>
          <p>{data && listSummary(view.type, data)}</p>
        </div>
        {onExport && <ExportList busy={exporting} disabled={!data?.items.length} onExport={onExport} />}
      </header>
      {chip && (
        <button type="button" className="ik-chip" aria-label={`${chip}. Show everything`} title="Show everything" onClick={clear}>
          <span>{chip}</span><Glyph name="close" size={14} />
        </button>
      )}
      {pending > 0 && <button type="button" className="act-news" onClick={showNews}>{fmtCount(pending)} new, show</button>}
      <div ref={scrollRef} className="act-scroll" tabIndex={0} role="group" aria-label="Activities, scrolls" aria-busy={feed.loading}>
        {error
          ? <p className="ik-quiet" role="alert">The list did not load. <button type="button" className="act-again" onClick={feed.refresh}>Try again</button></p>
          : <Items feed={feed} question={question} days={view.period !== 'day'} chip={chip} />}
      </div>
    </section>
  )
}

function ExportList({ busy, disabled, onExport }) {
  const label = busy ? 'Preparing the list' : 'Export this list'
  return (
    <button type="button" className="ik-icon-button" aria-label={label} title={label} aria-busy={busy} disabled={disabled}
      onClick={busy ? undefined : onExport}><Icon name="download" size={20} /></button>
  )
}

function Items({ feed: { data, fresh, loading, more }, question, days, chip }) {
  if (!data) return loading && <p className="ik-quiet" role="status">Loading…</p>
  if (!data.items.length) return <p className="ik-quiet">{chip ? 'Nothing here in this period.' : 'No activity in this period.'}</p>
  return (
    <>
      {byDay(data.items).map(([day, items]) => (
        <section key={day} aria-label={day}>
          {days && <h3>{day}</h3>}
          <ul>{items.map((item) => <Entry key={`${question} ${item.key}`} item={item} fresh={fresh.has(item.key)} />)}</ul>
        </section>
      ))}
      {data.has_more && <button type="button" className="ik-second-button" onClick={more}>Show more</button>}
    </>
  )
}

/** A drive test opens its site; a filing or a decision opens in place. */
function Entry({ item, fresh }) {
  const [open, setOpen] = useState(false)
  return (
    <li className={fresh ? 'is-fresh' : undefined}>
      {item.type === 'dt'
        ? <Link className="act-entry" to={siteRecordPath(item.work_item_id)}><Line item={item} /></Link>
        : (
          <button type="button" className="act-entry" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Line item={item} /><Glyph name="chevron" size={16} />
          </button>
        )}
      {open && <Villages item={item} />}
    </li>
  )
}

function Line({ item }) {
  const { icon, tone } = lookOf(item)
  return (
    <>
      <span className={`ik-tile ik-tone-${tone}`}><StatusIcon name={icon} /></span>
      <span className="act-what"><b>{titleOf(item)}</b> {tagOf(item)}<small>{item.contractor}, {provinceName(item.province)}</small></span>
      <time dateTime={item.at}>{clockOf(item)}</time>
    </>
  )
}

function Villages({ item }) {
  return (
    <div className="act-villages">
      <span>{item.letter ? `Letter ${item.letter}` : 'No letter number'}</span>
      {item.villages.map((v) => <Link key={v.id} to={siteRecordPath(v.work_item_id, v.code)}>{v.code ?? 'No village ID'}</Link>)}
    </div>
  )
}
