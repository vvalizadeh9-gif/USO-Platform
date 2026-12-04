import { useCallback, useEffect, useMemo, useState } from 'react'
import Icon from '../../components/Icon'
import PageFrame from '../../components/PageFrame'
import Select from '../../components/Select'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { detailMessage } from '../../lib/apiError'
import { formatNumber } from '../../lib/numbers'
import { toPersianDigits } from '../../lib/persianDigits'
import { usePageCrumb } from '../../shell/crumbs'
import { fetchCategories } from '../filing/api'
import { useDeferredSend } from '../mywork/useDeferredSend'
import { REVIEW_PATH, reviewFilings } from './api'
import LetterViewer from './LetterViewer'
import ReturnPanel from './ReturnPanel'
import VillageInbox from './VillageInbox'
import { useLetterPanel } from './useLetterPanel'
import { useVillageInbox } from './useVillageInbox'
import { groupByLetter, reviewBody, toggleLetter, toggleOne } from './villageModel'
import '../../styles/filing.css'
import '../../styles/validation.css'

const HOLD_SECONDS = 6
const LEAVE_MS = 200
const timeOf = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '')

/** Typing in a field never fires a shortcut. */
function isTyping(target) {
  if (!target || !(target instanceof Element)) return false
  if (target.closest('.uep-select')) return true
  if (target.closest('input, textarea, select, [contenteditable="true"]')) {
    return !(target instanceof HTMLInputElement && target.type === 'checkbox')
  }
  return false
}

/** "Confirmed 3 villages" with Undo and a 6-second bar. × sends it now. */
function HoldToast({ entry, onUndo, onSendNow }) {
  return (
    <div className="vl-toast" role="status" aria-live="polite">
      <Icon name="checkmark" size={16} />
      <span className="vl-toast-text">{entry.text}</span>
      <button type="button" className="vl-btn is-ghost" onClick={() => onUndo(entry.id)} disabled={entry.sending}>
        <Icon name="undo" size={16} /> Undo
      </button>
      <button type="button" className="ev-icon-btn" aria-label="Send now" onClick={() => onSendNow(entry.id)} disabled={entry.sending}>
        <Icon name="close" size={16} />
      </button>
      <span className="vl-toast-bar" style={{ animationDuration: `${HOLD_SECONDS}s` }} aria-hidden="true" />
    </div>
  )
}

function useCategories() {
  const [categories, setCategories] = useState([])
  useEffect(() => { fetchCategories().then(setCategories).catch(() => setCategories([])) }, [])
  return categories
}

/**
 * Acceptance › ICT validation / CRA validation (UEP-32 §4).
 *
 * Every filed village waits in one inbox, grouped by letter, late letters
 * first. The PM or a coordinator confirms or returns villages one by one or
 * in batches (a letter's checkbox selects all its villages); the letter and
 * its Excel attachment are on the right. Confirm and Return are held six
 * seconds for Undo, then sent to POST /acceptance/letters/review.
 */
export default function ValidationPage({ authority }) {
  usePageCrumb(`${authority} validation`)
  const { user } = useAuth()
  const toast = useToast()
  const v = useVillageInbox(authority)
  const deferred = useDeferredSend()
  const categories = useCategories()
  const panel = useLetterPanel(user?.id)
  const isPm = user?.role?.name === 'PM'

  const [selected, setSelected] = useState(() => new Set())
  const [focusedId, setFocusedId] = useState(null)
  const [openLetterId, setOpenLetterId] = useState(null)
  const [chosenCategory, setChosenCategory] = useState({})
  const [returning, setReturning] = useState(null)
  const [leaving, setLeaving] = useState(() => new Set())

  const data = v.data
  const groups = useMemo(() => groupByLetter(data?.letters || [], data?.rows || [], v.held), [data, v.held])
  const visible = useMemo(() => groups.flatMap((g) => g.rows), [groups])
  const byId = useMemo(() => new Map(visible.map((r) => [r.submission_id, r])), [visible])
  const chosen = useMemo(() => visible.filter((r) => selected.has(r.submission_id)), [visible, selected])
  const focused = byId.get(focusedId) || visible[0] || null
  const letterId = openLetterId && groups.some((g) => g.letter.id === openLetterId) ? openLetterId : focused?.letter_id
  const letter = (data?.letters || []).find((l) => l.id === letterId) || null

  // Selection follows what is still listed.
  useEffect(() => {
    setSelected((old) => new Set([...old].filter((id) => byId.has(id))))
  }, [byId])

  const focus = useCallback((row) => { setFocusedId(row.submission_id); setOpenLetterId(null) }, [])
  const clear = useCallback(() => { setSelected(new Set()); setReturning(null) }, [])

  const send = useCallback((decision, rows, reason = {}) => {
    if (!rows.length) return
    const ids = rows.map((r) => r.submission_id)
    const body = reviewBody({ authority, decision, rows, categories: chosenCategory, ...reason })
    const word = decision === 'confirm' ? 'Confirmed' : 'Returned'
    setLeaving(new Set(ids))
    setTimeout(() => { setLeaving(new Set()); v.hold(ids) }, LEAVE_MS)
    deferred.hold({
      text: `${word} ${formatNumber(rows.length)} ${rows.length === 1 ? 'village' : 'villages'}`,
      path: REVIEW_PATH,
      body,
      run: () => reviewFilings(body),
      onDone: async () => { await v.load(); v.release(ids) },
      onUndo: () => { v.release(ids); setSelected((old) => new Set([...old, ...ids])) },
      onFail: (err) => {
        v.release(ids)
        const stale = (err?.response?.data?.detail?.errors || []).filter((e) => e.code === 'stale')
        if (err?.response?.status === 409 && stale.length) {
          const first = stale[0]
          toast.info(`${formatNumber(stale.length)} already decided${first.decided_by ? ` by ${first.decided_by}` : ''}${first.decided_at ? ` · ${timeOf(first.decided_at)}` : ''}`)
          v.load()
        } else {
          toast.error('Nothing was saved', detailMessage(err, 'The server refused the request.'))
          setSelected((old) => new Set([...old, ...ids]))
        }
      },
    })
    clear()
  }, [authority, chosenCategory, deferred, v, toast, clear])

  const confirm = useCallback((rows) => send('confirm', rows), [send])
  const openReturn = useCallback((rows) => { if (rows.length) setReturning(rows) }, [])

  // ↑ / ↓ move the focus · X ticks it · C confirms the selection · Esc clears
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
      const at = visible.findIndex((r) => r.submission_id === focused?.submission_id)
      if ((key === 'ArrowDown' || key === 'ArrowUp') && visible.length) {
        e.preventDefault()
        const next = visible[Math.min(visible.length - 1, Math.max(0, at + (key === 'ArrowDown' ? 1 : -1)))]
        focus(next)
      } else if (key === 'x' && focused) {
        e.preventDefault()
        setSelected((s) => toggleOne(s, focused.submission_id))
      } else if (key === 'c' && chosen.length) {
        e.preventDefault()
        confirm(chosen)
      } else if (key === 'Escape' && !document.querySelector('.vx-full')) {
        clear()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [visible, focused, chosen, confirm, clear, focus])

  const counts = data?.counts
  const held = deferred.held[deferred.held.length - 1]
  const options = (items, all) => [<option key="" value="">{all}</option>, ...items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)]

  const header = (
    <div className="vx-head">
      <div className="fr-title-row vx-title-row">
        <h1 className="fr-h1 vx-h1">{authority} validation</h1>
        {counts && (
          <span className="vx-counts">
            <span><b>{formatNumber(counts.villages)}</b> {counts.villages === 1 ? 'village' : 'villages'}</span>
            {' · '}<span><b>{formatNumber(counts.letters)}</b> {counts.letters === 1 ? 'letter' : 'letters'}</span>
            {counts.late > 0 && <>{' · '}<span className="is-late"><b>{formatNumber(counts.late)}</b> late</span></>}
          </span>
        )}
        <span className="vx-spacer" />
        {!isPm && data?.area?.length > 0 && (
          <span className="vx-scope"><Icon name="location" size={16} /><bdi className="fa">{data.area.join(' · ')}</bdi></span>
        )}
      </div>
      <div className="vx-filters">
        <Select className="vx-pill" aria-label="Letter" value={v.filters.letter_id} onChange={(e) => v.setFilter('letter_id', e.target.value)}>
          <option value="">All letters</option>
          {(data?.letter_options || []).map((o) => (
            <option key={o.id} value={o.id}>{toPersianDigits(o.id)}{o.late ? ' · late' : ''}</option>
          ))}
        </Select>
        <button type="button" className="vx-chip is-late" aria-pressed={v.filters.late} onClick={() => v.setFilter('late', !v.filters.late)}>
          Late
        </button>
        <button type="button" className="vx-chip" aria-pressed={v.withRejection} onClick={() => v.setWithRejection(!v.withRejection)}>
          With a rejection
        </button>
        {isPm && (
          <>
            <Select className="vx-pill" aria-label="Contractor" value={v.filters.contractor_id} onChange={(e) => v.setFilter('contractor_id', e.target.value)}>
              {options(data?.contractors || [], 'Contractor')}
            </Select>
            <Select className="vx-pill" aria-label="Region" value={v.filters.region_id} onChange={(e) => v.setFilter('region_id', e.target.value)}>
              {options(data?.regions || [], 'All regions')}
            </Select>
          </>
        )}
        <label className="fr-search vx-search">
          <Icon name="search" size={16} />
          <span className="sr-only">Search villages</span>
          <input value={v.query} placeholder="Village, code or site" onChange={(e) => v.setQuery(e.target.value)} />
        </label>
        <button type="button" className="fr-btn vx-panel-btn" onClick={panel.toggle}>
          {panel.shown ? 'Hide letter' : 'Show letter'}
        </button>
      </div>
    </div>
  )

  if (v.error && !data) {
    return (
      <PageFrame bar={header} className="vx-page">
        <div className="vl-state is-page" role="alert">
          <b>Couldn't load {authority} validation.</b>
          <span>{v.error}</span>
          <button type="button" className="fr-btn" onClick={v.load}>Retry</button>
        </div>
      </PageFrame>
    )
  }

  const empty = data && (v.filtered ? (
    <div className="vl-state">
      <b>Nothing matches these filters</b>
      <button type="button" className="fr-btn" onClick={v.clearFilters}>Clear filters</button>
    </div>
  ) : (
    <div className="vl-state">
      <span className="vl-state-icon"><Icon name="checkmark--outline" size={20} /></span>
      <b>No {authority} villages waiting</b>
    </div>
  ))

  return (
    <PageFrame bar={header} className="vx-page">
      <div className={`vx-grid${panel.shown ? '' : ' is-full'}`}>
        <section className="vx-card vx-inbox" aria-label="Villages">
          <VillageInbox
            groups={groups}
            selected={selected}
            focusedId={focused?.submission_id}
            categories={categories}
            chosenCategory={chosenCategory}
            leaving={leaving}
            onToggle={(id) => setSelected((s) => toggleOne(s, id))}
            onToggleLetter={(rows) => setSelected((s) => toggleLetter(s, rows))}
            onFocus={focus}
            onOpenLetter={(id) => { setOpenLetterId(id); panel.show() }}
            onCategory={(id, code) => setChosenCategory((c) => ({ ...c, [id]: code }))}
            onConfirm={confirm}
            onReturn={openReturn}
            empty={empty}
          />
          {returning ? (
            <ReturnPanel
              key={returning.map((r) => r.submission_id).join(',')}
              count={returning.length}
              onSubmit={(reason) => send('return', returning, reason)}
              onCancel={() => setReturning(null)}
            />
          ) : (
            <footer className={`vx-foot${chosen.length ? ' is-active' : ''}`} aria-live="polite">
              {chosen.length ? (
                <>
                  <span className="vx-foot-text"><b>{formatNumber(chosen.length)}</b> selected</span>
                  <button type="button" className="fr-link" onClick={clear}>Clear</button>
                  <span className="vx-spacer" />
                  <button type="button" className="vx-act is-confirm" onClick={() => confirm(chosen)} aria-keyshortcuts="C">
                    <Icon name="checkmark" size={16} />Confirm selected<kbd className="vx-kbd">C</kbd>
                  </button>
                  <button type="button" className="vx-act is-return" onClick={() => openReturn(chosen)}>
                    <Icon name="undo" size={16} />Return selected
                  </button>
                </>
              ) : (
                <span className="vx-foot-text">Tick villages to act on several at once</span>
              )}
            </footer>
          )}
        </section>
        {panel.shown && (
          <LetterViewer authority={authority} letter={letter} villageCode={focused?.letter_id === letter?.id ? focused?.village_code : null} />
        )}
      </div>
      {held && <HoldToast key={held.id} entry={held} onUndo={deferred.undo} onSendNow={deferred.commit} />}
    </PageFrame>
  )
}
