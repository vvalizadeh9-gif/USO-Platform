// UEP-37: the header bell. A contractor, or a team that owns a basket, hears
// what others did on their villages without opening each one. The feed is the
// server's (GET /acceptance/updates); "unread" is the moment this browser last
// opened the bell, kept per user so a shared computer does not mix people.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client'
import Icon from './Icon'
import { unreadCount } from '../lib/unreadCount'
import { usePopover } from '../shell/usePopover'

const POLL_MS = 120000
const seenKey = (userId) => `uep.updates.seen.${userId}`

const filingPath = (i) => `/filing/${i.authority.toLowerCase()}?village=${i.village_id}`
const ago = (iso) => {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  return d <= 0 ? 'today' : `${d} d ago`
}

function Panel({ items, seen, onClose, openerRef }) {
  const ref = usePopover(onClose, openerRef)
  return (
    <>
      <div className="uep-backdrop uep-backdrop--clear" onClick={onClose} aria-hidden="true" />
      <div ref={ref} className="uep-pop uep-updates" role="dialog" aria-label="Updates">
        <b className="uep-updates-title">Updates on your villages</b>
        {items.length === 0 && <p className="uep-updates-empty">Nothing new in the last 30 days.</p>}
        <ul className="uep-updates-list">
          {items.map((i) => (
            <li key={i.id} className={!seen || i.at > seen ? 'is-new' : undefined}>
              <Link to={filingPath(i)} onClick={onClose}>
                <span className="uep-updates-head">
                  <span className="fa" dir="auto">{i.village}</span>
                  <small>{i.authority} · {i.by || 'System'} · {ago(i.at)}</small>
                </span>
                <span className="uep-updates-text">{i.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

export default function UpdatesBell({ user }) {
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(() => localStorage.getItem(seenKey(user?.id)))
  const buttonRef = useRef(null)
  const load = useCallback(() => api.get('/acceptance/updates').then((r) => setItems(r.data.items || [])).catch(() => {}), [])
  useEffect(() => {
    load()
    const t = setInterval(load, POLL_MS)
    return () => clearInterval(t)
  }, [load])

  const unread = unreadCount(items, seen)
  const toggle = () => {
    if (open) {
      const latest = items[0]?.at
      if (latest) { localStorage.setItem(seenKey(user?.id), latest); setSeen(latest) }
      setOpen(false)
    } else { load(); setOpen(true) }
  }
  // A role with no basket has an empty feed and no bell.
  if (items.length === 0 && !open && !seen) return null
  return (
    <>
      <button ref={buttonRef} type="button" className={`uep-icon-btn uep-bell${open ? ' is-open' : ''}`} aria-expanded={open}
        aria-label={unread ? `Updates, ${unread} new` : 'Updates'} onClick={toggle}>
        <Icon name="notification" size={20} />
        {unread > 0 && <span className="uep-bell-dot" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && <Panel items={items} seen={seen} onClose={toggle} openerRef={buttonRef} />}
    </>
  )
}
