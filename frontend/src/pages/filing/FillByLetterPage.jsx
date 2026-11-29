// Acceptance › Fill by letter (UEP-32 §3): one letter, many villages. Village
// codes and site IDs go in as chips; every requested technology starts
// approved; any ✗ rejects the village and asks for its category. Saved with
// POST /acceptance/cases/update `items`, one item per village.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon'
import PageFrame from '../../components/PageFrame'
import { useToast } from '../../context/ToastContext'
import { formatNumber } from '../../lib/numbers'
import { toPersianDigits } from '../../lib/persianDigits'
import { useHomeData } from '../../shell/HomeData'
import { usePageCrumb } from '../../shell/crumbs'
import { DigitInput } from '../mywork/LetterFields'
import * as api from './api'
import { newRequestId } from './filingModel'
import {
  APPROVED,
  REJECTED,
  allApproved,
  itemsBody,
  lettersVillages,
  letterSummary,
  openTechs,
  parseCodes,
  resolveCode,
} from './panelModel'
import '../../styles/filing.css'

const TECHS = ['2G', '3G', '4G']

function Step({ n, title, children }) {
  return (
    <section className="fr-step" aria-labelledby={`fr-step-${n}`}>
      <h2 className="fr-step-title" id={`fr-step-${n}`}><span className="fr-step-n" aria-hidden="true">{n}</span>{title}</h2>
      {children}
    </section>
  )
}

function Drop({ label, accept, file, busy, onFile, sub, action, onAction }) {
  const input = useRef(null)
  return (
    <div className={`fr-drop${file ? ' has-file' : ''}`}>
      <button type="button" className="fr-drop-main" disabled={busy} onClick={() => input.current?.click()}>
        <Icon name={file ? 'document' : 'upload'} size={20} />
        <span className="fr-drop-text">
          <span className="fr-drop-name">{busy ? 'Uploading…' : file ? file.name : label}</span>
          {file && <span className="fr-drop-sub">{sub}</span>}
        </span>
      </button>
      {file && <button type="button" className="fr-link" onClick={onAction}>{action}</button>}
      <input ref={input} type="file" hidden accept={accept} onChange={(e) => {
        const picked = e.target.files?.[0]
        e.target.value = ''
        if (picked) onFile(picked)
      }} />
    </div>
  )
}

function CodeInput({ chips, onAdd, onRemove }) {
  const [text, setText] = useState('')
  const commit = (value) => {
    const codes = parseCodes(value)
    if (codes.length) onAdd(codes)
    setText('')
  }
  return (
    <div className="fr-codebox">
      {chips.map((c) => (
        <span key={c.code} className={`fr-code is-${c.kind}`}>
          {c.kind === 'site' && <Icon name="connection-signal" size={16} />}
          {c.kind === 'missing' ? `${c.code} not found` : c.code}
          {c.kind === 'site' && <b>{toPersianDigits(String(c.villageIds.length))}</b>}
          <button type="button" aria-label={`Remove ${c.code}`} onClick={() => onRemove(c.code)}><Icon name="close" size={16} /></button>
        </span>
      ))}
      <input
        aria-label="Village codes and site IDs"
        value={text}
        onChange={(e) => {
          const v = e.target.value
          if (/[\s,،;]$/.test(v)) commit(v)
          else setText(v)
        }}
        onPaste={(e) => { e.preventDefault(); commit(e.clipboardData.getData('text')) }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); commit(text) }
          if (e.key === 'Backspace' && !text && chips.length) onRemove(chips[chips.length - 1].code)
        }}
      />
    </div>
  )
}

function MiniToggle({ tech, value, onChange }) {
  return (
    <span className="fr-mini" role="group" aria-label={`${tech} result`}>
      <button type="button" className="is-approved" aria-pressed={value === APPROVED} aria-label={`${tech} approved`} onClick={() => onChange(APPROVED)}>
        <Icon name="checkmark" size={16} />
      </button>
      <button type="button" className="is-rejected" aria-pressed={value === REJECTED} aria-label={`${tech} rejected`} onClick={() => onChange(REJECTED)}>
        <Icon name="close" size={16} />
      </button>
    </span>
  )
}

function Grid({ rows, picks, categories, categoryById, onPick, onCategory }) {
  return (
    <table className="fr-table fr-grid-table">
      <thead>
        <tr>
          <th scope="col">Village</th>
          <th scope="col">Site</th>
          {TECHS.map((t) => <th key={t} scope="col">{t}</th>)}
          <th scope="col">Category</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const own = picks[row.village_id] || {}
          const rejected = Object.values(own).includes(REJECTED)
          const states = Object.fromEntries(row.techs.map((t) => [t.tech, t.state]))
          return (
            <tr key={row.village_id} className={rejected ? 'is-rejected' : undefined}>
              <td><span className="fr-vname fa" dir="auto">{row.village_name}</span><span className="fr-sub">{row.village_code}</span></td>
              <td><span className="fr-site">{row.site_code}</span></td>
              {TECHS.map((t) => (
                <td key={t}>
                  {!states[t] && <span className="fr-sub">—</span>}
                  {states[t] === APPROVED && <span className="fr-tech is-approved" title={`${t} approved`}>{t}</span>}
                  {states[t] && states[t] !== APPROVED && (
                    <MiniToggle tech={`${row.village_code} ${t}`} value={own[t]} onChange={(v) => onPick(row.village_id, t, v)} />
                  )}
                </td>
              ))}
              <td>
                {rejected ? (
                  <select className={`fr-cat-select${categoryById[row.village_id] ? '' : ' is-missing'}`}
                    aria-label={`Category for ${row.village_code}`} required
                    value={categoryById[row.village_id] || ''} onChange={(e) => onCategory(row.village_id, e.target.value)}>
                    <option value="">Category</option>
                    {categories.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                  </select>
                ) : <span className="fr-sub">—</span>}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

export default function FillByLetterPage({ authority }) {
  usePageCrumb('Fill by letter')
  const toast = useToast()
  const home = useHomeData()
  const back = `/filing/${authority.toLowerCase()}`
  const [universe, setUniverse] = useState([])
  const [categories, setCategories] = useState([])
  const [letter, setLetter] = useState({ no: '', date: '', scan: null, excel: null })
  const [uploading, setUploading] = useState(null)
  const [chips, setChips] = useState([])
  const [picks, setPicks] = useState({})
  const [categoryById, setCategoryById] = useState({})
  const [comment, setComment] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(null)
  const requestId = useRef(newRequestId())

  useEffect(() => {
    api.fetchVillages({ authority }).then((d) => setUniverse(d.rows || [])).catch(() => setError('Could not load villages'))
    api.fetchCategories().then(setCategories).catch(() => setCategories([]))
  }, [authority])

  const byId = useMemo(() => Object.fromEntries(universe.map((r) => [r.village_id, r])), [universe])
  const villageIds = lettersVillages(chips)
  const rows = villageIds.map((id) => byId[id]).filter(Boolean)
  const summary = letterSummary(villageIds, picks, categoryById)
  const share = (n) => (rows.length ? (100 * n) / rows.length : 0)

  const addCodes = (codes) => {
    const fresh = codes.filter((c) => !chips.some((x) => x.code.toLowerCase() === c.toLowerCase()))
    const resolved = fresh.map((c) => resolveCode(c, universe))
    setChips((cs) => [...cs, ...resolved])
    setPicks((p) => {
      const next = { ...p }
      for (const id of resolved.flatMap((r) => r.villageIds)) {
        if (!next[id]) next[id] = allApproved(openTechs(byId[id]))
      }
      return next
    })
  }

  const attach = (key) => async (file) => {
    setUploading(key)
    try {
      const scan = await api.uploadScan(file)
      setLetter((l) => ({ ...l, [key]: { id: scan.scan_id, name: scan.filename } }))
      setError(null)
    } catch (err) {
      setError(err?.response?.data?.detail?.message || 'The file could not be attached')
    } finally {
      setUploading(null)
    }
  }

  const blocked = !rows.length || summary.needCategory > 0 || !comment.trim()
    || !letter.no.trim() || !letter.date.trim() || !letter.scan
  const save = async () => {
    if (blocked || busy) return
    setBusy(true)
    setError(null)
    try {
      const out = await api.saveUpdate(itemsBody({
        authority, comment, letter, requestId: requestId.current,
        items: rows.map((r) => ({ villageId: r.village_id, picks: picks[r.village_id], category: categoryById[r.village_id] })),
      }))
      requestId.current = newRequestId()
      const sent = out.in_validation?.length > 0
      setSaved({ number: letter.no, count: rows.length, sent })
      toast.success(`Letter ${toPersianDigits(letter.no)} saved`)
      home?.reload?.()
    } catch (err) {
      setError(err?.response?.data?.detail?.message || 'The save failed. Try again.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); save() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const restart = () => {
    setSaved(null); setChips([]); setPicks({}); setCategoryById({}); setComment('')
    setLetter({ no: '', date: '', scan: null, excel: null })
    api.fetchVillages({ authority }).then((d) => setUniverse(d.rows || [])).catch(() => {})
  }

  const titleBar = (
    <div className="fr-title-row">
      <Link to={back} className="fr-icon-btn" aria-label={`Back to ${authority} filing`} title={`Back to ${authority} filing`}>
        <Icon name="arrow--left" size={16} />
      </Link>
      <h1 className="fr-h1">Fill by letter</h1>
      <span className={`fr-auth is-${authority.toLowerCase()}`}>{authority}</span>
    </div>
  )

  if (saved) {
    return (
      <PageFrame className="fr-page" bar={titleBar}>
        <section className="fr-card fr-saved" aria-live="polite">
          <span className="fr-saved-ok"><Icon name="checkmark" size={20} /></span>
          <h2 className="fr-saved-title">
            Letter <bdi className="fa">{toPersianDigits(saved.number)}</bdi> saved · {formatNumber(saved.count)} villages {saved.sent ? `sent to ${authority} validation` : 'updated'}
          </h2>
          <div className="fr-saved-actions">
            <Link to={back} className="fr-btn">Back to {authority} filing</Link>
            <button type="button" className="fr-btn fr-btn-primary" onClick={restart}>Fill another letter</button>
          </div>
        </section>
      </PageFrame>
    )
  }

  const removeChip = (code) => setChips((cs) => cs.filter((c) => c.code !== code))
  return (
    <PageFrame className="fr-page" bar={titleBar}>
      <div className="fr-letter-grid">
        <section className="fr-card fr-steps" aria-label="Letter">
          <Step n={1} title="Letter">
            <div className="fr-two">
              <label className="fr-field"><span className="fr-label">Number <span className="fr-req">*</span></span>
                <DigitInput value={letter.no} placeholder="۹۹۴۱" onChange={(no) => setLetter((l) => ({ ...l, no }))} />
              </label>
              <label className="fr-field"><span className="fr-label">Date <span className="fr-req">*</span></span>
                <DigitInput value={letter.date} placeholder="۱۴۰۵/۰۹/۰۷" onChange={(date) => setLetter((l) => ({ ...l, date }))} />
              </label>
            </div>
            <Drop label="Scan (PDF) *" accept=".pdf" file={letter.scan} busy={uploading === 'scan'} onFile={attach('scan')}
              sub="Scan" action="Replace" onAction={() => setLetter((l) => ({ ...l, scan: null }))} />
            <Drop label="Excel attachment · optional" accept=".xlsx" file={letter.excel} busy={uploading === 'excel'} onFile={attach('excel')}
              sub="Excel attachment · optional" action="Remove" onAction={() => setLetter((l) => ({ ...l, excel: null }))} />
          </Step>
          <Step n={2} title="Villages in the letter">
            <CodeInput chips={chips} onAdd={addCodes} onRemove={removeChip} />
          </Step>
          <Step n={3} title="Comment">
            <label className="fr-field"><span className="sr-only">Comment (required)</span>
              <textarea className="fr-textarea" value={comment} onChange={(e) => setComment(e.target.value)} />
            </label>
          </Step>
          {error && <p className="fr-error" role="alert">{error}</p>}
        </section>
        <section className="fr-card fr-list" aria-label="Villages in the letter">
          <div className="fr-toolbar">
            <span className="fr-card-title">{formatNumber(rows.length)} villages</span>
            <button type="button" className="fr-btn fr-btn-sm" disabled={!rows.length}
              onClick={() => { setPicks(Object.fromEntries(rows.map((r) => [r.village_id, allApproved(openTechs(r))]))); setCategoryById({}) }}>
              All approved
            </button>
          </div>
          <div className="fr-scroll">
            {rows.length > 0 && (
              <Grid rows={rows} picks={picks} categories={categories} categoryById={categoryById}
                onPick={(id, tech, v) => setPicks((p) => ({ ...p, [id]: { ...p[id], [tech]: v } }))}
                onCategory={(id, code) => setCategoryById((c) => ({ ...c, [id]: code }))} />
            )}
          </div>
          <footer className="fr-sumbar">
            <span className="fr-stack" aria-hidden="true">
              <i style={{ width: `${share(summary.approved)}%`, background: 'var(--uep-case-approved)' }} />
              <i style={{ width: `${share(summary.rejected)}%`, background: 'var(--uep-case-rejected)' }} />
            </span>
            <span className="fr-sum-text">
              <b>{formatNumber(summary.approved)}</b> villages approved · <b>{formatNumber(summary.rejected)}</b> villages rejected
            </span>
            {summary.needCategory > 0 && <span className="fr-sum-need">{formatNumber(summary.needCategory)} need a category</span>}
            <span className="fr-spacer" />
            <button type="button" className="fr-btn fr-btn-primary" disabled={blocked || busy} onClick={save}>
              {busy && <span className="spinner fl-spinner" aria-hidden="true" />}
              Save {formatNumber(rows.length)} villages<kbd className="fr-kbd">Ctrl ↵</kbd>
            </button>
          </footer>
        </section>
      </div>
    </PageFrame>
  )
}
