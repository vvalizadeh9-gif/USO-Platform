import { useEffect, useMemo, useRef, useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import NumberStrip from '../../components/work-kit/NumberStrip'
import WorkBones from '../../components/work-kit/WorkBones'
import WorkCard, { EmptyNote } from '../../components/work-kit/WorkCard'
import WorkToast from '../../components/work-kit/WorkToast'
import { useSay } from '../../components/work-kit/useSay'
import { useAuth } from '../../context/AuthContext'
import { FEATURE, can } from '../../lib/access'
import { isPlainKey } from '../../lib/keyboard'
import { BackForm, ChangeForm, CommentForm, DecideBar } from './CheckFoot'
import CheckList from './CheckList'
import LetterViewer from './LetterViewer'
import { AllOrOne, ClearButton } from './PageFilters'
import RecoveryCard from './RecoveryCard'
import { RETURN, checkParts, groupRows, inPart, tickGroup, tickOne } from './checkModel'
import { useChecks, useReasonBook } from './useAcceptanceData'
import { useArrowKeys } from './useArrowKeys'
import { useChecking } from './useChecking'
import { useDebounced } from './useDebounced'
import { useVillageExport } from './useVillageExport'
import { HOLD_MS } from './useDeferredSend'
import '../../styles/acceptance.css'

/** Nothing opened yet: the first group stands open. */
const FIRST = undefined
const NO_FILTERS = { contractor: '', region: '' }

/** X ticks the village, C confirms what is ticked, Escape starts over. */
function useCheckKeys({ row, onTick, onConfirm, onEscape }) {
  const keys = useRef({})
  keys.current = { x: () => row && onTick(row), c: onConfirm, Escape: onEscape }
  useEffect(() => {
    const onKey = (e) => {
      const run = isPlainKey(e) && keys.current[e.key.length === 1 ? e.key.toLowerCase() : e.key]
      if (!run) return
      e.preventDefault()
      run()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

function CheckFoot({ checking, group, row, book, narrowed }) {
  const { form, setForm, ticks, setTicks, rows, busy } = checking
  const close = () => setForm(null)
  if (form?.kind === 'back') return <BackForm key={form.rows[0].key} rows={form.rows} onCancel={close} onSend={(reason) => checking.decide(form.rows, RETURN, reason)} />
  if (form?.kind === 'change') return <ChangeForm key={form.rows[0].key} row={form.rows[0]} book={book} onCancel={close} onKeep={(change) => checking.keepChange(form.rows[0], change)} />
  if (form?.kind === 'comment') return <CommentForm rows={form.rows} busy={busy} onCancel={close} onSave={(text) => checking.saveComment(form.rows, text)} />
  const ticked = rows.filter((row) => ticks.has(row.key))
  // A letter is one proof for all its villages; a recovery is the proof of one.
  const target = ticked.length ? ticked : group?.letter ? group.rows : row && [row]
  if (!target?.length) return null
  return (
    <DecideBar rows={target} ticked={ticked.length > 0} letter={group?.letter} narrowed={narrowed} on={{
      untick: () => setTicks(new Set()), confirm: checking.confirm,
      askBack: (some) => setForm({ kind: 'back', rows: some }), askComment: (some) => setForm({ kind: 'comment', rows: some }),
    }} />
  )
}

/** The letter of the open group, or what the owner of a recovered village did. */
function SideCard({ group, row, authority, onFailed, foot }) {
  if (!group) return <WorkCard label="Letter"><div className="wk-empty">No letter open</div></WorkCard>
  return group.letter ? <LetterViewer letter={group.letter} code={row?.village_code} foot={foot} /> : <RecoveryCard row={row} authority={authority} onFailed={onFailed} foot={foot} />
}

/**
 * ICT validation and CRA validation (UEP-82): MTN's check of what teams
 * recovered and contractors filed. The villages stand under their letters,
 * late ones first; the letter is at the right. A decision is held six seconds
 * for Undo.
 */
export default function ValidationPage({ authority }) {
  const readOnly = !can(useAuth().user, authority === 'ICT' ? FEATURE.ICT_VALIDATION : FEATURE.CRA_VALIDATION, 'edit')
  const [filters, setFilters] = useState(NO_FILTERS)
  const [part, setPart] = useState('')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState(FIRST)
  const [chosenKey, setChosenKey] = useState(null)
  const { say, message } = useSay()
  const load = useChecks(authority, { ...filters, q: useDebounced(query) })
  const book = useReasonBook(authority)
  const file = useVillageExport('validation', { authority, part, contractor_id: filters.contractor, region_id: filters.region, q: query })
  const checking = useChecking({ authority, load, say })
  const { rows, ticks, setTicks, form, setForm, entry } = checking
  const { data, error, reload } = load

  const groups = useMemo(() => groupRows(inPart(rows, part), data?.letters ?? []), [rows, part, data?.letters])
  const group = openId === null ? null : groups.find((g) => g.id === openId) ?? groups[0] ?? null
  const row = group?.rows.find((r) => r.key === chosenKey) ?? group?.rows[0] ?? null
  // A tick on a village that a filter hides would be decided unseen.
  const listed = useMemo(() => groups.flatMap((g) => g.rows), [groups])
  useEffect(() => {
    setTicks((old) => { const next = listed.filter((r) => old.has(r.key)).map((r) => r.key); return next.length === old.size ? old : new Set(next) })
  }, [listed, setTicks])

  const choose = (next) => setChosenKey(next.key)
  const tick = (next) => { setForm(null); setTicks((old) => tickOne(old, next, listed)) }
  useArrowKeys((way) => { const next = group?.rows[group.rows.indexOf(row) + way]; if (next) choose(next) })
  useCheckKeys({
    row: readOnly ? null : row, onTick: tick,
    onConfirm: () => { const some = listed.filter((r) => ticks.has(r.key)); if (some.length) checking.confirm(some) },
    onEscape: () => { setTicks(new Set()); setForm(null) },
  })
  const clear = () => { setFilters(NO_FILTERS); setPart(''); setQuery('') }
  const failedAgain = Boolean(data) && error
  useEffect(() => { if (failedAgain) say.bad(failedAgain) }, [failedAgain, say])

  const title = `${authority} validation`
  const hasFilter = Boolean(filters.contractor || filters.region)
  const narrowed = hasFilter || Boolean(part || query)
  const setFilter = (key) => (value) => setFilters((old) => ({ ...old, [key]: value }))
  const on = {
    choose, tick, confirm: checking.confirm,
    open: (id) => { setOpenId(id); setChosenKey(null); setForm(null) },
    tickGroup: (g) => { setForm(null); setTicks((old) => tickGroup(old, g, listed)) },
    change: (r) => { choose(r); setForm({ kind: 'change', rows: [r] }) },
    askBack: (some) => { choose(some[0]); setForm({ kind: 'back', rows: some }) },
  }
  return (
    <InsightsPage title={title} className="av-page" {...file} find={{ hint: 'Village, code, site or letter', value: query, onChange: setQuery }} filters={data && (
      <>
        {hasFilter && <ClearButton onClear={() => setFilters(NO_FILTERS)} />}
        <AllOrOne label="Contractor" all="All contractors" options={data.contractors} value={filters.contractor} onChange={setFilter('contractor')} />
        <AllOrOne label="Region" all="All regions" options={data.regions} value={filters.region} onChange={setFilter('region')} />
      </>
    )}>
      {!data && (error ? <InsightsFailed what={title} onRetry={reload} /> : <WorkBones />)}
      {data && (
        <div className="wk-work av-checks">
          <WorkCard label="Villages to check" head={(
            <NumberStrip label="Show villages" total={rows.length} parts={checkParts(rows)} value={part} onChange={setPart} />
          )}>
            {groups.length ? (
              <CheckList groups={groups} openId={group?.id ?? null} chosen={row?.key ?? null} ticks={ticks} leaving={checking.leaving}
                changing={form?.kind === 'change' ? form.rows[0].key : null} readOnly={readOnly} on={on} />
            ) : (
              <EmptyNote icon={<Glyph name={narrowed ? 'search' : 'tick'} size={28} />} title={narrowed ? 'No village matches' : `No ${authority} villages to check`}>
                {narrowed && <button type="button" className="ik-second-button" onClick={clear}>Show all</button>}
              </EmptyNote>
            )}
          </WorkCard>
          <SideCard group={group} row={row} authority={authority} onFailed={say.bad}
            foot={!readOnly && <CheckFoot checking={checking} group={group} row={row} book={book} narrowed={narrowed} />} />
        </div>
      )}
      {entry
        ? <WorkToast key={entry.id} holdMs={HOLD_MS} busy={entry.sending} onUndo={() => checking.undo(entry.id)}>{entry.text}</WorkToast>
        : message}
    </InsightsPage>
  )
}
