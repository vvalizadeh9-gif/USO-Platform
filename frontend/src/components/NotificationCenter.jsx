// UEP-41: the header's notification center, for contractors, basket teams,
// coordinators and the PM. The feed is derived on the server from records that
// already exist (GET /me/notifications/feed); read state is the server's too,
// so it follows a person from one computer to the next. Roles with nothing to
// act on (Viewer, regional manager) get `enabled: false` and no bell.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client'
import { useToast } from '../context/ToastContext'
import {
  badgeText, bellLabel, grouped, markAllRead, markRead, targetPath, tileOf, timeLabel,
} from '../lib/notifications'
import { BACKGROUND_HEADERS } from '../lib/session'
import { usePopover } from '../shell/usePopover'
import Icon from './Icon'
import { Tabs } from './ui'

const POLL_MS = 60000
const EMPTY = { items: [], unread_count: 0, enabled: false }

/** The last feed, for the next page of the same person: every page has its own
 * top bar, and without it the bell would leave and push what is beside it. */
let last = { userId: null, feed: EMPTY }

/** The feed, polled every minute while the tab is visible and again on focus. */
function useFeed(userId) {
  const [feed, setFeed] = useState(() => (last.userId === userId ? last.feed : EMPTY))
  useEffect(() => { last = { userId, feed } }, [userId, feed])
  const load = useCallback(
    (config) => api.get('/me/notifications/feed', config).then((r) => setFeed(r.data)).catch(() => {}),
    [],
  )
  useEffect(() => {
    load()
    const shown = (config) => { if (document.visibilityState === 'visible') load(config) }
    // The timer's own reads must not keep an unattended session alive.
    const timer = setInterval(() => shown({ headers: BACKGROUND_HEADERS }), POLL_MS)
    const back = () => shown()
    window.addEventListener('focus', back)
    document.addEventListener('visibilitychange', back)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', back)
      document.removeEventListener('visibilitychange', back)
    }
  }, [load])
  return [feed, setFeed]
}

/** An optimistic change: shown at once, undone with a toast if the call fails. */
function useOptimistic(feed, setFeed) {
  const toast = useToast()
  return useCallback((change, call) => {
    const before = feed
    setFeed(change(feed))
    call().catch(() => {
      setFeed(before)
      toast.error('Could not mark as read', 'Please try again.')
    })
  }, [feed, setFeed, toast])
}

function Row({ item, now, isContractor, onOpen }) {
  const tile = tileOf(item.kind)
  return (
    <li>
      <Link to={targetPath(item, isContractor)} className={`uep-note${item.unread ? ' is-unread' : ''}`} onClick={() => onOpen(item)}>
        <span className={`uep-note-tile is-${tile.tone}`} aria-hidden="true"><Icon name={tile.icon} size={16} /></span>
        <span className="uep-note-body">
          <span className="uep-note-title">
            {item.title}{item.place && <> <span className="fa" dir="auto">{item.place}</span></>}
          </span>
          {item.sub && <span className="uep-note-sub">{item.sub}</span>}
        </span>
        <span className="uep-note-end">
          <span className="uep-note-time">{timeLabel(item.at, now)}</span>
          {item.unread && <span className="uep-note-dot"><span className="sr-only">Unread</span></span>}
        </span>
      </Link>
    </li>
  )
}

function Panel({ feed, isContractor, onOpen, onReadAll, onClose, openerRef }) {
  const ref = usePopover(onClose, openerRef)
  const [tab, setTab] = useState('all')
  const now = new Date()
  const shown = tab === 'unread' ? feed.items.filter((i) => i.unread) : feed.items
  return (
    <>
      <div className="uep-backdrop uep-backdrop--clear" onClick={onClose} aria-hidden="true" />
      <section ref={ref} className="uep-pop uep-notes" role="dialog" aria-label="Notifications">
        <div className="uep-notes-head">
          <span className="uep-notes-mark" aria-hidden="true"><Icon name="notification--new" size={16} /></span>
          <h2>Notifications</h2>
          <button type="button" className="uep-notes-readall" onClick={onReadAll} disabled={feed.unread_count === 0}>
            Mark all as read
          </button>
        </div>
        <Tabs
          className="uep-notes-tabs"
          label="Show"
          panelId="uep-notes-list"
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'all', label: 'All' },
            { key: 'unread', label: 'Unread', count: feed.unread_count, countLabel: 'unread' },
          ]}
        />
        <div className="uep-notes-list" id="uep-notes-list" role="tabpanel" aria-labelledby={`uep-notes-list-tab-${tab}`}>
          {shown.length === 0 && <p className="uep-notes-empty">You’re all caught up.</p>}
          {grouped(shown, now).map((g) => (
            <section key={g.name} aria-label={g.name}>
              <h3 className="uep-notes-group">{g.name}</h3>
              <ul>
                {g.items.map((item) => (
                  <Row key={item.key} item={item} now={now} isContractor={isContractor} onOpen={onOpen} />
                ))}
              </ul>
            </section>
          ))}
        </div>
        <p className="uep-notes-foot">Last 30 days</p>
      </section>
    </>
  )
}

/** `variant="rail"` (UEP-47) draws a labelled rail row with the unread
 * count as a red pill; the default is a bell. It is solid while something is
 * unread, with the count beside its top corner, never over it. */
export default function NotificationCenter({ user, variant = 'icon' }) {
  const [feed, setFeed] = useFeed(user?.id)
  const [open, setOpen] = useState(false)
  const buttonRef = useRef(null)
  const apply = useOptimistic(feed, setFeed)
  const close = useCallback(() => setOpen(false), [])

  const onOpen = (item) => {
    setOpen(false)
    if (item.unread) apply((f) => markRead(f, [item.key]), () => api.post('/me/notifications/read', { keys: [item.key] }))
  }
  const onReadAll = () => apply(markAllRead, () => api.post('/me/notifications/read-all'))

  if (!feed.enabled) return null
  const unread = feed.unread_count
  const bell = unread > 0 ? 'notification--new' : 'notification'
  return (
    <>
      {variant === 'rail' ? (
        <button ref={buttonRef} type="button" className={`uep-rail-row${open ? ' is-open' : ''}`} data-tip="Notifications"
          aria-expanded={open} aria-haspopup="dialog" aria-label={bellLabel(unread)} onClick={() => setOpen(!open)}>
          <Icon name={bell} size={16} />
          <span className="uep-rail-row-label">Notifications</span>
          {unread > 0 && <span className="uep-rail-pill" aria-hidden="true">{badgeText(unread)}</span>}
        </button>
      ) : (
        <button ref={buttonRef} type="button" className={`uep-icon-btn uep-bell${open ? ' is-open' : ''}`}
          aria-expanded={open} aria-haspopup="dialog" aria-label={bellLabel(unread)} onClick={() => setOpen(!open)}>
          <Icon name={bell} size={22} />
          {unread > 0 && <span className="uep-bell-dot" aria-hidden="true">{badgeText(unread)}</span>}
        </button>
      )}
      {open && (
        <Panel feed={feed} isContractor={user?.role?.name === 'Contractor'} onOpen={onOpen}
          onReadAll={onReadAll} onClose={close} openerRef={buttonRef} />
      )}
    </>
  )
}
