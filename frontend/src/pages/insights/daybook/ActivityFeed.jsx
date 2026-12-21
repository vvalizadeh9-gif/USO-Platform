// The Activity sidebar: the newest 30 activities, letters that open into
// their villages, and (on Day) a button that brings in what arrived since
// (UEP-43b). Newer activities are counted, never inserted under the pointer.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../../components/Icon'
import {
  TYPE_LABELS, feedAria, pendingLabel, subParts, tagOf, timeLabel, titleOf, villagePath,
} from './daybookModel'

const ICONS = { dt: 'cell-tower', filed: 'document', approved: 'checkmark--outline', rejected: 'misuse' }

function Row({ item, period, fresh, hour }) {
  const [open, setOpen] = useState(false)
  const letter = item.kind === 'letter'
  const body = (
    <>
      <span className="dbk-feed-icon" data-type={item.type} aria-hidden="true"><Icon name={ICONS[item.type]} size={16} /></span>
      <span className="dbk-feed-main">
        <span className="dbk-feed-line">
          <span className={letter ? 'dbk-feed-title' : 'dbk-feed-title dbk-code'}>{titleOf(item)}</span>
          <span className="dbk-feed-tag">{tagOf(item)}</span>
        </span>
        <span className="dbk-feed-sub">
          {subParts(item).map((p, i) => (
            <span key={i}>{i > 0 && ' · '}{p.fa ? <bdi>{p.text}</bdi> : p.text}</span>
          ))}
        </span>
      </span>
      <span className="dbk-feed-end">
        <span className="dbk-feed-time">{timeLabel(item.at, period)}</span>
        {letter && <Icon name="chevron--down" size={16} className={open ? 'dbk-flip' : undefined} />}
      </span>
    </>
  )
  let head
  if (letter) {
    head = (
      <button type="button" className="dbk-feed-btn" aria-expanded={open} aria-label={feedAria(item, period)}
        onClick={() => setOpen((v) => !v)}>{body}</button>
    )
  } else if (item.kind === 'village' && item.villages[0]) {
    head = (
      <Link className="dbk-feed-btn" aria-label={feedAria(item, period)}
        to={villagePath(item.authority, item.villages[0].id)}>{body}</Link>
    )
  } else {
    head = <div className="dbk-feed-btn" aria-label={feedAria(item, period)} role="group">{body}</div>
  }
  return (
    <div role="listitem" className={fresh ? 'dbk-feed-item is-new' : 'dbk-feed-item'}>
      {hour && <div className="dbk-hour" aria-hidden="true">{hour}</div>}
      {head}
      {letter && open && (
        <div className="dbk-feed-chips">
          {item.villages.map((v) => (
            <Link key={v.id} className="dbk-code dbk-vchip" to={villagePath(item.authority, v.id)}>{v.code ?? v.id}</Link>
          ))}
          {item.more > 0 && <span className="dbk-more">+{item.more} more</span>}
        </div>
      )}
    </div>
  )
}

/** On a day, the first activity of each hour carries its hour ("14:00"). */
function hourStart(items, i, period) {
  if (period !== 'day') return null
  const hour = (item) => timeLabel(item.at, 'day').slice(0, 2)
  return i === 0 || hour(items[i - 1]) !== hour(items[i]) ? `${hour(items[i])}:00` : null
}

export default function ActivityFeed({ feed, period, live, type, onClearType }) {
  const fresh = new Set(feed.fresh)
  return (
    <aside className="dbk-feed" aria-label="Activity">
      <div className="dbk-feed-head">
        <h2>Activity</h2>
        {live && <span className="dbk-live"><i aria-hidden="true" />Live</span>}
        {type && (
          <span className="dbk-chip dbk-chip-small">
            {TYPE_LABELS[type]}
            <button type="button" aria-label="Show all activity types" onClick={onClearType}>
              <Icon name="close" size={16} />
            </button>
          </span>
        )}
      </div>
      <div className="dbk-feed-scroll" aria-busy={feed.loading}>
        {live && feed.pending > 0 && (
          <div className="dbk-pending">
            <button type="button" onClick={feed.show}>
              <span aria-hidden="true">↑</span> {pendingLabel(feed.pending)}
            </button>
          </div>
        )}
        <div role="list">
          {feed.items.map((item, i) => (
            <Row key={item.key} item={item} period={period} fresh={fresh.has(item.key)}
              hour={hourStart(feed.items, i, period)} />
          ))}
        </div>
        {feed.error && <p className="dbk-empty" role="alert">{feed.error} <button type="button" className="dbk-link" onClick={feed.retry}>Try again</button></p>}
        {!feed.loading && !feed.error && !feed.items.length && <p className="dbk-empty">No activity for this filter.</p>}
        {feed.hasMore && <button type="button" className="dbk-link dbk-load" onClick={feed.more}>Load more</button>}
      </div>
    </aside>
  )
}
