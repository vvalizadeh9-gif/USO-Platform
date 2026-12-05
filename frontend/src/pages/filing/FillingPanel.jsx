// ICT / CRA filing's filling panel (UEP-32 §2.4, refined in UEP-35): always
// open, never scrolls. A result per requested technology; one rejected
// technology rejects the village and asks for one category; any result asks
// for the letter (number, Gregorian date, optional Scan and Attachments).
// Save is never silently disabled: it shows what is missing, next to each field.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import Icon from '../../components/Icon'
import { ConfirmDialog } from '../../components/ui'
import { tehranTodayIso } from '../../lib/dtDate'
import LetterFields, { BLANK_LETTER } from './LetterFields'
import {
  APPROVED,
  REJECTED,
  allApproved,
  basketFor,
  commentBody,
  footerText,
  itemsBody,
  needsLetter,
  nowLabel,
  openTechs,
  panelProblems,
  partialSplit,
  problemSummary,
  statusPill,
  togglePick,
  villageOutcome,
} from './panelModel'
import { newRequestId } from './filingModel'

/** Only states worth reading next to the result buttons; waiting says nothing new. */
const STATE_WORDS = { approved: 'Approved', rejected: 'Rejected before', in_validation: 'In validation' }

function Header({ row, position, total, isContractor, onStep }) {
  const meta = [row.village_code, row.site_code, row.province, isContractor ? null : row.contractor].filter(Boolean)
  return (
    <header className="fr-panel-head">
      <div className="fr-panel-title">
        <h2 className="fr-panel-name fa" dir="auto">{row.village_name || row.village_code}</h2>
        <span className="fr-panel-meta">{meta.join(' · ')}</span>
      </div>
      <span className="fr-panel-pos">{position} of {total}</span>
      <button type="button" className="fr-icon-btn" aria-label="Previous village" title="Previous village" onClick={() => onStep(-1)}>
        <Icon name="chevron--up" size={16} />
      </button>
      <button type="button" className="fr-icon-btn" aria-label="Next village" title="Next village" onClick={() => onStep(1)}>
        <Icon name="chevron--down" size={16} />
      </button>
    </header>
  )
}

function NowLine({ row }) {
  const pill = statusPill(row)
  const c = row.last_comment
  return (
    <div className="fr-now">
      <span className={`fr-pill is-${pill.tone}`}>{nowLabel(row)}</span>
      <span className={`fr-now-days${row.over_sla ? ' is-late' : ''}`}>{row.days_in_basket} d</span>
      {c && (
        <span className="fr-now-comment" title={`${c.text}${c.by ? ` · ${c.by}` : ''}${c.age_days != null ? ` · ${c.age_days} d ago` : ''}`}>
          {c.text}
        </span>
      )}
    </div>
  )
}

function TechRows({ row, picks, onPick, onAll }) {
  return (
    <div className="fr-block">
      <div className="fr-caption-row">
        <span className="fr-caption">Result per technology</span>
        <button type="button" className="fr-link" onClick={onAll}>All approved</button>
      </div>
      <div className="fr-tech-group">
        {row.techs.map((t) => (
          <div key={t.tech} className="fr-tech-row">
            <span className="fr-tech-name">{t.tech}</span>
            <span className={`fr-tech-state is-${t.state}`}>{STATE_WORDS[t.state] || ''}</span>
            {t.state !== APPROVED && (
              <div className="fr-seg" role="group" aria-label={`${t.tech} result`}>
                <button type="button" className="is-approved" aria-pressed={picks[t.tech] === APPROVED} onClick={() => onPick(t.tech, APPROVED)}>
                  <Icon name="checkmark" size={16} />Approved
                </button>
                <button type="button" className="is-rejected" aria-pressed={picks[t.tech] === REJECTED} onClick={() => onPick(t.tech, REJECTED)}>
                  <Icon name="close" size={16} />Rejected
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function RejectionBox({ categories, category, onCategory, basket, error }) {
  return (
    <div className={`fr-reject fr-appear${error ? ' is-invalid' : ''}`}>
      <div className="fr-caption-row">
        <span className="fr-caption" id="fr-cat-label">Village rejected · category <span className="fr-req">*</span></span>
        {error
          ? <span className="fr-field-error" id="fr-cat-err"><Icon name="warning" size={16} />{error}</span>
          : basket && <span className="fr-goes">→ {basket} basket</span>}
      </div>
      <div className="fr-cats" role="radiogroup" aria-labelledby="fr-cat-label" aria-describedby={error ? 'fr-cat-err' : undefined}>
        {categories.map((c) => (
          <button key={c.code} type="button" role="radio" aria-checked={category?.code === c.code}
            className="fr-cat" onClick={() => onCategory(c)}>{c.label}</button>
        ))}
      </div>
    </div>
  )
}

/** The panel for one village. Keyed by village, so a new village starts blank. */
const FIELD_OF = { letter_no: 'no', letter_number: 'no', letter_date: 'date', scan: 'files', scan_ids: 'files', attachment: 'files', comment: 'comment', category: 'category' }
const FOCUS = { category: '.fr-cats [role=radio]', no: '[id$="-no"]', date: '.fr-date input', files: '.fd-box', comment: '.fr-textarea' }

/** Server field errors, per panel field, in its own words when it gave some. */
function serverProblems(err) {
  const out = {}
  for (const e of err?.response?.data?.detail?.errors || []) {
    const field = FIELD_OF[e.field]
    if (field && !out[field]) out[field] = e.message || 'Check this field.'
  }
  return out
}

const isDirtyState = ({ picks, category, comment, letter }) => Boolean(
  Object.keys(picks).length || category || comment.trim() || letter.no || letter.date
  || letter.scans.length || letter.attachments.length,
)

/** UEP-36: the picks of a returned round, for the technologies still open. */
const returnedPicks = (back, open) => Object.fromEntries(
  Object.entries(back.techs || {}).filter(([tech]) => open.includes(tech)),
)

const when = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '')
const BY = { PM: 'the PM', Coordinator: 'the coordinator' }

/** The contractor's reminder of who sent the village back, and why. */
function ReturnedNote({ back }) {
  return (
    <div className="fr-returned" role="note">
      <b>Returned by {BY[back.role] || back.by || 'the reviewer'}{back.at ? ` on ${when(back.at)}` : ''}</b>
      <span>{back.reason}</span>
      <span className="fr-returned-hint">Your earlier answers are filled in. Correct them and submit again.</span>
    </div>
  )
}

const FillingPanel = forwardRef(function FillingPanel(
  { authority, row, position, total, categories, can, isContractor, onStep, onSave }, ref,
) {
  const open = openTechs(row)
  const back = row.returned
  const [picks, setPicks] = useState(() => (back ? returnedPicks(back, open) : {}))
  const [category, setCategory] = useState(() => (back?.category ? categories.find((c) => c.code === back.category) || null : null))
  const [letter, setLetter] = useState(() => (back ? { ...BLANK_LETTER, no: back.letter_no || '', date: back.letter_date || '' } : BLANK_LETTER))
  const [comment, setComment] = useState(back?.comment || '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const [touched, setTouched] = useState({})
  const [fromServer, setFromServer] = useState({})
  const [confirming, setConfirming] = useState(false)
  const requestId = useRef(newRequestId())
  const bodyRef = useRef(null)
  const today = tehranTodayIso()

  const locked = row.in_validation || row.read_only
  const canLetter = Boolean(can?.record_letters) && !locked
  const outcome = villageOutcome(picks, open)
  const basket = outcome === REJECTED ? basketFor(category, row.contractor) : null
  const foot = footerText(outcome, picks, open, basket)
  const problems = panelProblems({ outcome, category, comment, letter, today })
  const shown = (field) => (showAll || touched[field] ? problems[field] : null) || fromServer[field] || null
  const commentOnly = outcome === 'none'
  const summary = showAll ? problemSummary(problems) : null

  // A server error belongs to the value it was about: editing clears it.
  useEffect(() => { setFromServer({}) }, [letter.no, letter.date, comment, category])

  const send = async () => {
    setConfirming(false)
    setBusy(true)
    setMessage(null)
    const body = commentOnly
      ? commentBody({ authority, villageId: row.village_id, comment, requestId: requestId.current })
      : itemsBody({ authority, comment, letter, requestId: requestId.current,
        items: [{ villageId: row.village_id, picks, category: category?.code }] })
    try {
      await onSave(body, { commentOnly })
      requestId.current = newRequestId()
    } catch (err) {
      const fields = serverProblems(err)
      setFromServer(fields)
      setMessage(Object.keys(fields).length ? null : err?.response?.data?.detail?.message || 'The save failed. Try again.')
      setBusy(false)
    }
  }

  const save = () => {
    if (busy || locked) return
    const first = Object.keys(problems)[0]
    if (first) {
      setShowAll(true)
      bodyRef.current?.querySelector(FOCUS[first])?.focus()
      return
    }
    if (outcome === 'partial') setConfirming(true)
    else send()
  }
  useImperativeHandle(ref, () => ({
    save,
    isDirty: () => !locked && (back
      ? JSON.stringify({ picks, category: category?.code, comment, no: letter.no, date: letter.date, f: letter.scans.length + letter.attachments.length })
        !== JSON.stringify({ picks: returnedPicks(back, open), category: back.category || undefined, comment: back.comment || '', no: back.letter_no || '', date: back.letter_date || '', f: 0 })
      : isDirtyState({ picks, category, comment, letter })),
  }))

  const split = partialSplit(picks, open)
  return (
    <section className="fr-card fr-panel" aria-label="Filling panel" aria-busy={busy || undefined}>
      <Header row={row} position={position} total={total} isContractor={isContractor} onStep={onStep} />
      <div className="fr-panel-body" key={row.village_id} ref={bodyRef}>
        <NowLine row={row} />
        {locked ? (
          <div className="fr-quiet">
            <span>
              {row.in_validation
                ? `Sent to ${authority} validation. Nothing to fill until it is checked.`
                : `In the ${row.basket_owner} basket. Nothing to fill here.`}
            </span>
            <button type="button" className="fr-btn" onClick={() => onStep(1)}>Next village</button>
          </div>
        ) : (
          <form className="fr-form" noValidate onSubmit={(e) => { e.preventDefault(); save() }}>
            {back && canLetter && <ReturnedNote back={back} />}
            {row.with_others && canLetter && (
              <p className="fr-quiet fr-with-others" role="note">
                <span>With {row.basket_owner}. Your letter goes to validation and moves the village only when it is confirmed.</span>
              </p>
            )}
            {canLetter && open.length > 0 && (
              <TechRows row={row} picks={picks}
                onPick={(tech, result) => setPicks((p) => togglePick(p, tech, result))}
                onAll={() => setPicks(allApproved(open))} />
            )}
            {outcome === REJECTED && (
              <RejectionBox categories={categories} category={category} onCategory={setCategory}
                basket={basket} error={shown('category')} />
            )}
            {canLetter && (
              <LetterFields idPrefix={`fr-${row.village_id}`} letter={letter} setLetter={setLetter} compact
                today={today} errors={{ no: shown('no'), date: shown('date') }}
                onLeave={(field) => setTouched((t) => ({ ...t, [field]: true }))} />
            )}
            {needsLetter(outcome) && shown('files') && (
              <span className="fr-field-error"><Icon name="warning" size={16} />{shown('files')}</span>
            )}
            <div className="fr-field fr-comment">
              <div className="fr-caption-row">
                <label className="fr-label" htmlFor={`fr-${row.village_id}-comment`}>Comment <span className="fr-req" aria-hidden="true">*</span></label>
                {shown('comment') && (
                  <span className="fr-field-error" id={`fr-${row.village_id}-comment-err`}><Icon name="warning" size={16} />{shown('comment')}</span>
                )}
              </div>
              <textarea id={`fr-${row.village_id}-comment`} className={`fr-textarea${shown('comment') ? ' is-invalid' : ''}`}
                value={comment} aria-required="true" aria-invalid={Boolean(shown('comment')) || undefined}
                aria-describedby={shown('comment') ? `fr-${row.village_id}-comment-err` : undefined}
                placeholder="What did the letter say, or what happens next?"
                onChange={(e) => setComment(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, comment: true }))} />
            </div>
            {message && <p className="fr-error" role="alert">{message}</p>}
            <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
          </form>
        )}
      </div>
      {!locked && (
        <footer className="fr-panel-foot">
          <span className={`fr-foot-text is-${summary ? 'rejected' : foot.tone}`} role="status">{summary || foot.text}</span>
          <button type="button" className="fr-btn fr-btn-primary" disabled={busy} onClick={save}>
            {busy && <span className="spinner fl-spinner" aria-hidden="true" />}
            {commentOnly ? 'Save comment' : 'Submit and next'}
            <kbd className="fr-kbd">Ctrl ↵</kbd>
          </button>
        </footer>
      )}
      <ConfirmDialog
        open={confirming}
        title="Submit a partial result?"
        message={`Only ${split.set.join(', ')} ${split.set.length === 1 ? 'has' : 'have'} a result. ${split.left.join(', ')} will stay waiting for ${authority}.`}
        confirmLabel={`Submit ${split.set.join(', ')} only`}
        busy={busy}
        onCancel={() => setConfirming(false)}
        onConfirm={send}
      />
    </section>
  )
})

export default FillingPanel
