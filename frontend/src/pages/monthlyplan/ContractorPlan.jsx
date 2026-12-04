import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../../api/client'
import { MonthText, Shamsi } from '../../components/DateText'
import { Drawer, EmptyState, Loading } from '../../components/ui'
import { useToast } from '../../context/ToastContext'
import { toPersianDigits } from '../../lib/persianDigits'
import { previousPeriod } from '../../lib/shamsi'
import PlanCard from './PlanCard'
import RevisionBlock from './RevisionBlock'
import Revisions from './Revisions'
import Standing from './Standing'
import { MAX_COMMITTED, andList, daysText, isAnswering, isEditable, parseCount } from './planForm'
import { canAskRevision, revisionNote, revisionRows } from './revision'
import { PLAN_CARDS } from './streams'

function getMy(year, month, stream) {
  return api.get('/pip/my', { params: { year, month, stream } }).then((r) => r.data)
}

/** Every stream's /pip/my for one month, keyed by stream code. */
const getAll = async (year, month) => {
  const reads = await Promise.all(PLAN_CARDS.map((s) => getMy(year, month, s.key)))
  return Object.fromEntries(PLAN_CARDS.map((s, i) => [s.key, reads[i]]))
}

const countText = (context) => (context.planning.committed_count == null ? '' : String(context.planning.committed_count))

/** The month before `period` in a stream's history, when it reaches that far. */
function monthBefore(context, { year, month }) {
  const before = previousPeriod(year, month)
  return context.history.find((p) => p.shamsi_year === before.year && p.shamsi_month === before.month)
}

/**
 * The contractor's own side of the monthly plan, on one screen (UEP-39).
 *
 * Left: the DT, Acceptance, ICT and CRA PIPs of the month, on one form with
 * one Submit. They are separate plans on the server (one per stream), decided
 * by the PM separately, so each card carries its own status and PM comment.
 * Under it, until the end of day 15, the way to ask the PM to change one of
 * the running month's approved numbers.
 *
 * Right: where the running month stands and the six months behind it, for one
 * stream at a time, from the services the dashboards read.
 *
 * Nothing here names another company or shows the Internal PIP: every call
 * reads the caller's own contractor off their session.
 */
export default function ContractorPlan({ period, onCompany }) {
  const toast = useToast()
  // Per stream: the planning month's context, and the running month's.
  const [planning, setPlanning] = useState(null)
  const [running, setRunning] = useState(null)
  const [counts, setCounts] = useState({})
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [denied, setDenied] = useState(false)
  // One panel at a time: the revision block, or one stream's versions.
  const [panel, setPanel] = useState(null)
  const generation = useRef(0)

  const { year, month } = period

  /** `keep`: the streams whose typed number stays (the server refused it). */
  const load = useCallback(async (keep = []) => {
    const mine = ++generation.current
    const current = () => mine === generation.current
    setDenied(false)
    try {
      const next = await getAll(year, month)
      const at = next.DT.current_month
      const same = at?.shamsi_year === year && at?.shamsi_month === month
      if (!current()) return
      setPlanning(next)
      onCompany?.(next.DT.contractor_name)
      // The inputs follow the server's numbers on every load, including after
      // a submit: the value on screen should be the value on record.
      setCounts((old) => Object.fromEntries(
        PLAN_CARDS.map((s) => [s.key, keep.includes(s.key) ? old[s.key] : countText(next[s.key])]),
      ))
      // The month now running, for the revision block.
      const now = !at?.shamsi_year || same ? next : await getAll(at.shamsi_year, at.shamsi_month)
      if (current()) setRunning(at?.shamsi_year ? now : null)
    } catch (err) {
      if (!current()) return
      // A staff account reaching this screen, which the route guard should
      // have prevented -- but the server is what decides, and saying so
      // beats an empty card.
      if (err.response?.status === 403) setDenied(true)
      else toast.error('Could not load your plan', 'Please refresh.')
      setPlanning(null)
      setRunning(null)
    }
  }, [year, month, toast, onCompany])

  useEffect(() => {
    setErrors({})
    load()
  }, [load])

  if (denied) {
    return (
      <EmptyState
        title="This form belongs to a contractor account"
        hint="Your account does not act for a contractor, so there is no plan here to fill in."
      />
    )
  }
  if (!planning) return <Loading label="Loading your plan" />

  const context = planning.DT
  const open = PLAN_CARDS.filter((s) => isEditable(planning[s.key].planning.status))

  function setCount(key, value) {
    setCounts((c) => ({ ...c, [key]: value }))
    setErrors((e) => ({ ...e, [key]: undefined }))
  }

  /** The first number that is missing or not one, as the toast says it. */
  function problem(s) {
    const value = parseCount(counts[s.key])
    if (value === undefined) return { title: `Your ${s.short} PIP is not a number`, text: `A whole number between 0 and ${MAX_COMMITTED}.` }
    if (value === null) return { title: `Enter your ${s.short} PIP`, text: `Enter a number of ${s.unit}.` }
    return null
  }

  async function submit() {
    const problems = open.map((s) => [s.key, problem(s)]).filter(([, p]) => p)
    if (problems.length) {
      setErrors(Object.fromEntries(problems.map(([key, p]) => [key, p.text])))
      toast.error(problems[0][1].title, problems[0][1].text)
      return
    }
    setBusy(true)
    const done = []
    const refused = {}
    // One call per stream, one after the other, so a failure can be named.
    for (const s of open) {
      try {
        await api.post('/pip/my', {
          year, month, stream: s.key, committed_count: parseCount(counts[s.key]), submit: true,
        })
        done.push(s.short)
      } catch (err) {
        const detail = err.response?.data?.detail
        refused[s.key] = typeof detail === 'string' ? detail : 'Please try again'
      }
    }
    setBusy(false)
    setErrors(refused)
    const failed = PLAN_CARDS.filter((s) => refused[s.key])
    if (failed.length === 0) {
      toast.success('Handed in', `Your ${toPersianDigits(context.planning.label)} ${andList(done)} PIP ${done.length > 1 ? 'are' : 'is'} with the PM.`)
    } else {
      toast.error(
        done.length ? `Only your ${andList(done)} PIP was handed in` : 'Could not submit',
        failed.map((s) => `${s.short}: ${refused[s.key]}`).join(' · '),
      )
    }
    load(Object.keys(refused))
  }

  return (
    <div className="cp-grid">
      <section className="cp-panel" aria-label="Your plan">
        <PlanHead planning={planning} />
        <div className="cp-cards">
          {PLAN_CARDS.map((s) => (
            <PlanCard
              key={s.key}
              stream={s}
              planning={planning[s.key].planning}
              last={monthBefore(planning[s.key], period)}
              value={counts[s.key] ?? ''}
              error={errors[s.key]}
              showVersion={sharedVersion(planning) == null}
              busy={busy}
              onChange={(v) => setCount(s.key, v)}
              onHistory={() => setPanel({ year, month, stream: s.key })}
            />
          ))}
        </div>
        {running && <RevisionLink running={running} onOpen={() => setPanel('revision')} />}
        <PlanFoot planning={planning} counts={counts} open={open} busy={busy} onSubmit={submit} />
      </section>

      <Standing contexts={planning} />

      <Drawer open={panel === 'revision'} onClose={() => setPanel(null)} title={<RevisionTitle running={running} />}>
        {running && (
          <RevisionBlock
            running={running}
            onChanged={() => load()}
            onHistory={(stream) => {
              const at = context.current_month
              setPanel({ year: at.shamsi_year, month: at.shamsi_month, stream })
            }}
          />
        )}
        <div className="cp-drawer-foot">
          <button type="button" className="btn btn-sm" onClick={() => setPanel(null)}>Close</button>
        </div>
      </Drawer>
      <Drawer open={Boolean(panel?.stream)} onClose={() => setPanel(null)}>
        {panel?.stream && <Revisions period={panel} stream={panel.stream} isContractor onClose={() => setPanel(null)} />}
      </Drawer>
    </div>
  )
}

/** The version, when the four plans are on the same one. */
function sharedVersion(planning) {
  const versions = new Set(PLAN_CARDS.map((s) => planning[s.key].planning.version || 1))
  return versions.size === 1 ? [...versions][0] : null
}

function PlanHead({ planning }) {
  const all = PLAN_CARDS.map((s) => planning[s.key].planning)
  const { shamsi_year: year, shamsi_month: month } = all[0]
  // The four streams share a deadline today; the earliest is the one to meet.
  const due = all.reduce((a, b) => (b.days_remaining < a.days_remaining ? b : a))
  const version = sharedVersion(planning)
  return (
    <header className="cp-panel-head">
      <h2>Your plan for <MonthText year={year} month={month} /></h2>
      <span className="cp-due">
        Due <Shamsi>{toPersianDigits(due.deadline_shamsi)}</Shamsi> ·{' '}
        <span className={due.days_remaining < 0 ? 'cp-late' : undefined}>{daysText(due.days_remaining)}</span>
        {version != null && ` · Version ${version}`}
      </span>
    </header>
  )
}

function PlanFoot({ planning, counts, open, busy, onSubmit }) {
  const filled = PLAN_CARDS.filter((s) => {
    const { status, committed_count: committed } = planning[s.key].planning
    return isEditable(status) ? parseCount(counts[s.key]) != null : committed != null
  }).length
  const locked = PLAN_CARDS.length - open.length
  const again = open.some((s) => isAnswering(planning[s.key].planning.status))
  return (
    <footer className="cp-foot">
      <span><b>{filled} of {PLAN_CARDS.length}</b> plans filled</span>
      {open.length > 0 && locked > 0 && (
        <span className="cp-foot-note">
          Hands in your {andList(open.map((s) => s.short))} PIP only; the {locked === 1 ? 'other is' : 'others are'} with the PM already.
        </span>
      )}
      {open.length > 0 && (
        <button type="button" className="cp-submit" disabled={busy} onClick={onSubmit}>{again ? 'Resubmit' : 'Submit to PM'}</button>
      )}
    </footer>
  )
}

function RevisionTitle({ running }) {
  if (!running) return null
  const { shamsi_year: year, shamsi_month: month } = running.DT.planning
  return <>Your approved PIP · <MonthText year={year} month={month} /></>
}

/** The quiet way to the revision panel; nothing while nothing is approved. */
function RevisionLink({ running, onOpen }) {
  const rows = revisionRows(running)
  if (rows.length === 0) return null
  const name = <Shamsi>{rows[0].planning.shamsi_month_name}</Shamsi>
  const note = revisionNote(rows)
  return (
    <div className="cp-revise">
      <button type="button" className="cp-link" onClick={onOpen}>
        {rows.some((r) => canAskRevision(r.planning)) ? <>Ask the PM to change the {name} plan</> : <>Your approved {name} plan</>}
      </button>
      {note && <span> · {note}</span>}
    </div>
  )
}
