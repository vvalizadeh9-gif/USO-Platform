// ICT / CRA filing's filling panel (UEP-32 §2.4): always open, never scrolls.
// A result per requested technology; one rejected technology rejects the
// village and asks for one category; a status change asks for the letter.
import { forwardRef, useImperativeHandle, useRef, useState } from 'react'
import Icon from '../../components/Icon'
import { DigitInput } from '../mywork/LetterFields'
import { uploadScan } from './api'
import {
  APPROVED,
  REJECTED,
  allApproved,
  basketFor,
  blockReason,
  commentBody,
  footerText,
  itemsBody,
  nowLabel,
  openTechs,
  statusPill,
  togglePick,
  villageOutcome,
} from './panelModel'
import { newRequestId } from './filingModel'

const STATE_WORDS = { approved: 'Approved', rejected: 'Rejected', waiting: 'Waiting', in_validation: 'In validation' }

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
            <span className="fr-tech-state"><i className={`fr-dot is-${t.state}`} aria-hidden="true" />{STATE_WORDS[t.state]}</span>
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

function RejectionBox({ categories, category, onCategory, basket }) {
  return (
    <div className="fr-reject fr-appear">
      <div className="fr-caption-row">
        <span className="fr-caption" id="fr-cat-label">Village rejected · category <span className="fr-req">*</span></span>
        {basket && <span className="fr-goes">→ {basket} basket</span>}
      </div>
      <div className="fr-cats" role="radiogroup" aria-labelledby="fr-cat-label">
        {categories.map((c) => (
          <button key={c.code} type="button" role="radio" aria-checked={category?.code === c.code}
            className="fr-cat" onClick={() => onCategory(c)}>{c.label}</button>
        ))}
      </div>
    </div>
  )
}

function UploadSquare({ label, required, accept, file, busy, onFile }) {
  const input = useRef(null)
  return (
    <div className="fr-field">
      <span className="fr-label">{label}{required && <span className="fr-req"> *</span>}</span>
      <button type="button" className={`fr-square${file ? ' has-file' : ''}`} disabled={busy}
        title={file?.name} aria-label={file ? `${label}: ${file.name}` : `Attach ${label.toLowerCase()}`}
        onClick={() => input.current?.click()}>
        <Icon name={file ? 'document' : 'upload'} size={16} />
        <span className="fr-square-name">{busy ? '…' : file ? file.name : 'Attach'}</span>
      </button>
      <input ref={input} type="file" hidden accept={accept} onChange={(e) => {
        const picked = e.target.files?.[0]
        e.target.value = ''
        if (picked) onFile(picked)
      }} />
    </div>
  )
}

function LetterRow({ letter, onLetter, onError }) {
  const [busy, setBusy] = useState(null)
  const attach = (key) => async (file) => {
    setBusy(key)
    try {
      const scan = await uploadScan(file)
      onLetter({ [key]: { id: scan.scan_id, name: scan.filename } })
    } catch (err) {
      onError(err?.response?.data?.detail?.message || 'The file could not be attached')
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className="fr-letter fr-appear">
      <label className="fr-field">
        <span className="fr-label">Letter number <span className="fr-req">*</span></span>
        <DigitInput value={letter.no} placeholder="۹۸۷۰" onChange={(no) => onLetter({ no })} />
      </label>
      <label className="fr-field">
        <span className="fr-label">Date <span className="fr-req">*</span></span>
        <DigitInput value={letter.date} placeholder="۱۴۰۵/۰۹/۰۷" onChange={(date) => onLetter({ date })} />
      </label>
      <UploadSquare label="Scan" required accept=".pdf" file={letter.scan} busy={busy === 'scan'} onFile={attach('scan')} />
      <UploadSquare label="Excel" accept=".xlsx" file={letter.excel} busy={busy === 'excel'} onFile={attach('excel')} />
    </div>
  )
}

const BLANK = { no: '', date: '', scan: null, excel: null }

/** The panel for one village. Keyed by village, so a new village starts blank. */
const FillingPanel = forwardRef(function FillingPanel(
  { authority, row, position, total, categories, can, isContractor, onStep, onSave }, ref,
) {
  const open = openTechs(row)
  const [picks, setPicks] = useState({})
  const [category, setCategory] = useState(null)
  const [letter, setLetter] = useState(BLANK)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const requestId = useRef(newRequestId())

  const locked = row.in_validation || row.read_only
  const canLetter = Boolean(can?.record_letters) && !locked
  const outcome = villageOutcome(picks, open)
  const basket = outcome === REJECTED ? basketFor(category, row.contractor) : null
  const foot = footerText(outcome, picks, open, basket)
  const blocked = blockReason({ outcome, category, comment, letter })
  const commentOnly = outcome === 'none'

  const save = async () => {
    if (busy || blocked || locked) return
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
      setMessage(err?.response?.data?.detail?.message || 'The save failed. Try again.')
      setBusy(false)
    }
  }
  useImperativeHandle(ref, () => ({ save }))

  return (
    <section className="fr-card fr-panel" aria-label="Filling panel" aria-busy={busy || undefined}>
      <Header row={row} position={position} total={total} isContractor={isContractor} onStep={onStep} />
      <div className="fr-panel-body" key={row.village_id}>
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
          <form className="fr-form" onSubmit={(e) => { e.preventDefault(); save() }}>
            {canLetter && open.length > 0 && (
              <TechRows row={row} picks={picks}
                onPick={(tech, result) => setPicks((p) => togglePick(p, tech, result))}
                onAll={() => setPicks(allApproved(open))} />
            )}
            {outcome === REJECTED && (
              <RejectionBox categories={categories} category={category} onCategory={setCategory} basket={basket} />
            )}
            {!commentOnly && <LetterRow letter={letter} onLetter={(patch) => setLetter((l) => ({ ...l, ...patch }))} onError={setMessage} />}
            <label className="fr-field fr-comment">
              <span className="fr-label">Comment <span className="fr-req">*</span></span>
              <textarea className="fr-textarea" value={comment} onChange={(e) => setComment(e.target.value)} />
            </label>
            {message && <p className="fr-error" role="alert">{message}</p>}
            <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
          </form>
        )}
      </div>
      {!locked && (
        <footer className="fr-panel-foot">
          <span className={`fr-foot-text is-${foot.tone}`}>{foot.text}</span>
          <button type="button" className="fr-btn fr-btn-primary" disabled={Boolean(blocked) || busy}
            title={blocked || undefined} onClick={save}>
            {busy && <span className="spinner fl-spinner" aria-hidden="true" />}
            {blocked === 'Pick a category' ? blocked : commentOnly ? 'Save comment' : 'Save and next'}
            {!blocked && <kbd className="fr-kbd">Ctrl ↵</kbd>}
          </button>
        </footer>
      )}
    </section>
  )
})

export default FillingPanel
