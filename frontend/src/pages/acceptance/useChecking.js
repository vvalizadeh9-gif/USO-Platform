import { useCallback, useMemo, useState } from 'react'
import { ROW_LEAVE_MS } from '../../components/work-kit/SortList'
import { detailMessage } from '../../lib/apiError'
import { newRequestId } from '../../lib/requestId'
import { useHomeData } from '../../shell/HomeData'
import { saveUpdate } from './api'
import { CONFIRM, checkRows, decidedWords, decisionRequest, withoutReason } from './checkModel'
import { commentBody } from './formModel'
import { useDeferredSend } from './useDeferredSend'
import { nameOf, villages } from './words'

const NOTHING = new Set()
const without = (set, keys) => new Set([...set].filter((key) => !keys.includes(key)))

/** "3 already decided by Sara, 10:05", or null for any other refusal. */
function staleWords(err) {
  const stale = (err?.response?.data?.detail?.errors ?? []).filter((e) => e.code === 'stale')
  if (err?.response?.status !== 409 || !stale.length) return null
  const { decided_by: by, decided_at: at } = stale[0]
  const time = at && new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return [`${villages(stale.length)} already decided${by ? ` by ${by}` : ''}`, time].filter(Boolean).join(', ')
}

/**
 * The decisions on a validation page: what is ticked, which reasons are
 * changed here, and every confirm or return, held six seconds for Undo.
 * @param {{ authority: string, load: ReturnType<typeof import('../../components/useLoad').useLoad>, say: { good: Function, bad: Function } }} props
 */
export function useChecking({ authority, load, say }) {
  const { data, reload } = load
  const home = useHomeData()
  const { held: entry, hold, undo } = useDeferredSend()
  const [ticks, setTicks] = useState(NOTHING)
  const [changes, setChanges] = useState({})
  const [held, setHeld] = useState(NOTHING)
  const [leaving, setLeaving] = useState(null)
  /** The one small form in the foot: { kind: 'back' | 'change' | 'comment', rows }. */
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const rows = useMemo(() => checkRows(data, changes, held), [data, changes, held])

  const decide = useCallback((decided, decision, reason) => {
    const keys = decided.map((row) => row.key)
    const going = { keys: new Set(keys), way: decision === CONFIRM ? 'on' : 'back' }
    const stay = () => setLeaving((now) => (now === going ? null : now))
    const slid = setTimeout(() => { stay(); setHeld((old) => new Set([...old, ...keys])) }, ROW_LEAVE_MS)
    const release = () => { clearTimeout(slid); stay(); setHeld((old) => without(old, keys)) }
    const refresh = async () => { await reload(); release(); home?.reload?.() }
    setForm(null)
    setTicks((old) => without(old, keys))
    setLeaving(going)
    hold({
      ...decisionRequest({ authority, decision, rows: decided, reason, requestId: newRequestId() }),
      text: decidedWords(decided, decision),
      onDone: refresh,
      onUndo: release,
      onFail: (err) => {
        say.bad(staleWords(err) ?? `Nothing was saved. ${detailMessage(err, 'Check your connection, then try again.')}`)
        refresh()
      },
    })
  }, [authority, hold, reload, home, say])

  const confirm = useCallback((decided) => {
    const open = withoutReason(decided)
    if (!open) { decide(decided, CONFIRM); return }
    say.bad(`${nameOf(open)} is rejected without a reason. Pick one first.`)
    setForm({ kind: 'change', rows: [open] })
  }, [decide, say])

  const keepChange = (row, change) => {
    setChanges((old) => ({ ...old, [row.key]: change }))
    setForm(null)
    say.good(`${nameOf(row)}: ${change.reason}, owner ${change.ownerName}`)
  }

  const saveComment = async (on, comment) => {
    setBusy(true)
    try {
      await saveUpdate(commentBody({ authority, villageIds: on.map((row) => row.village_id), comment, requestId: newRequestId() }))
      setForm(null)
      say.good(`Comment saved for ${villages(on.length)}`)
    } catch (err) {
      say.bad(detailMessage(err, 'The comment was not saved. Try again.'))
    } finally {
      setBusy(false)
    }
  }
  return { rows, ticks, setTicks, leaving, form, setForm, busy, decide, confirm, keepChange, saveComment, entry, undo }
}
