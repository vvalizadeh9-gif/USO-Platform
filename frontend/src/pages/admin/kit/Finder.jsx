import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import Glyph from '../../../components/insights-kit/Glyph'
import { useAuth } from '../../../context/AuthContext'
import { FEATURE as F, can, meets } from '../../../lib/access'
import { useReads } from '../../../lib/useReads'
import { roleText } from '../people/roles'
import { Face } from './parts'

/** What can be done in Admin: by the new words and by the old page names. */
const JOBS = [
  { icon: 'plus', name: 'Add a person', also: 'new user account create password', to: '/admin/people/new', need: [F.USERS, 'edit'] },
  { icon: 'buildings', name: 'Choose which contractors are shown', also: 'hide show add contractor company', to: '/admin/contractors', need: F.CONTRACTORS },
  { icon: 'lock', name: 'Change what a role can do', also: 'access roles permissions matrix users', to: '/admin/people?view=access', need: F.ACCESS },
  { icon: 'map', name: 'Give a province to a coordinator', also: 'hand over region province assignments map', to: '/admin/people?view=provinces', need: F.PROVINCE_ASSIGNMENTS },
  { icon: 'timer', name: 'Change an SLA', also: 'sla policies days limits', to: '/admin/sla', need: F.SLA_POLICIES },
  { icon: 'tools', name: 'Problem categories', also: 'problems repair fix', to: '/admin/problem-categories', need: F.PROBLEM_CATEGORIES },
  { icon: 'comment', name: 'Reasons', also: 'rejection return send back', to: '/admin/reasons', need: F.REASONS },
  { icon: 'upload', name: 'Bring in a file', also: 'cpm import data import mojri upload', to: '/admin/data', need: { any: [[F.CPM_IMPORT, 'edit'], [F.DATA_IMPORT, 'edit'], [F.MOJRI_UPLOAD, 'edit']] } },
  { icon: 'download', name: 'Get a template', also: 'templates empty excel mojri', to: '/admin/data', need: { any: [[F.DATA_IMPORT, 'edit'], F.MOJRI_TEMPLATE] } },
  { icon: 'trash', name: 'Erase CPM data', also: 'delete wipe', to: '/admin/data?erase=cpm', need: [F.CPM_IMPORT, 'edit'] },
  { icon: 'trash', name: 'Erase all data', also: 'delete wipe everything', to: '/admin/data?erase=all', need: [F.CPM_IMPORT, 'edit'] },
  { icon: 'sign-in', name: 'Sign-in page', also: 'notice message support contact', to: '/admin/sign-in-page', need: F.SIGNIN_SETTINGS },
  { icon: 'scroll', name: 'See the history', also: 'audit log', to: '/admin/system', need: F.AUDIT_LOG },
  { icon: 'activity', name: 'User activity', also: 'who used uep', to: '/admin/activity', need: F.USER_ACTIVITY },
  { icon: 'pulse', name: 'See if UEP is healthy', also: 'system health backup', to: '/admin/system', need: F.SYSTEM_HEALTH },
]
const MOST_PEOPLE = 5

/** Finds a person or a job and goes there. */
export default function Finder({ onClose }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [text, setText] = useState('')
  const [at, setAt] = useState(0)
  const list = useRef(null)
  const people = useReads(can(user, F.USERS) ? [{ url: '/admin/users', params: { limit: 500 } }] : []).data?.[0]
  const jobs = useMemo(() => JOBS.filter((job) => meets(user, job.need)), [user])

  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const fits = (said) => words.every((w) => said.toLowerCase().includes(w))
  const persons = words.length === 0 ? [] : (people ?? [])
    .filter((p) => fits(`${p.full_name} ${p.username} ${p.email ?? ''} ${roleText(p.role.name)}`)).slice(0, MOST_PEOPLE)
    .map((p) => ({ key: `p${p.id}`, face: p.full_name, name: p.full_name, note: roleText(p.role.name), to: `/admin/people/${p.id}` }))
  const found = [...persons, ...jobs.filter((job) => fits(`${job.name} ${job.also}`)).map((job) => ({ ...job, key: job.name }))]

  useEffect(() => setAt(0), [text])
  useEffect(() => { list.current?.children[at]?.scrollIntoView?.({ block: 'nearest' }) }, [at])
  const run = (item) => { if (item) { onClose(); navigate(item.to) } }
  const key = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step && found.length) { e.preventDefault(); setAt((at + step + found.length) % found.length) }
    if (e.key === 'Enter') run(found[at])
    if (e.key === 'Escape') onClose()
    if (e.key === 'Tab') e.preventDefault()
  }
  return createPortal(
    <div className="adm-app adm-scrim is-top" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="adm-finder" role="dialog" aria-modal="true" aria-label="Find or do something">
        <label>
          <Glyph name="search" size={24} />
          <input autoFocus aria-label="What do you want to do?" placeholder="What do you want to do?" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={key}
            role="combobox" aria-expanded="true" aria-controls="adm-found" aria-activedescendant={found[at] ? `adm-found-${at}` : undefined} />
        </label>
        <ul id="adm-found" role="listbox" aria-label="Found" ref={list}>
          {found.map((item, i) => (
            <li key={item.key} id={`adm-found-${i}`} role="option" aria-selected={i === at} onMouseMove={() => i !== at && setAt(i)} onClick={() => run(item)}>
              {item.face ? <Face name={item.face} size="is-small" /> : <Glyph name={item.icon} size={22} />}<b>{item.name}</b>{item.note && <small>{item.note}</small>}
            </li>
          ))}
          {!found.length && <li className="adm-hint">Nothing found for “{text}”</li>}
        </ul>
      </div>
    </div>,
    document.body,
  )
}
