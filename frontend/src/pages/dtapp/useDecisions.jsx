import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../../api/client'
import { ROW_LEAVE_MS } from '../../components/work-kit/SortList'
import WorkToast from '../../components/work-kit/WorkToast'
import { canUndo, logAction, markAction } from '../../lib/actionLog'
import { detailMessage } from '../../lib/apiError'
import { reducedMotion } from '../../lib/motionPreference'

const HOLD_MS = 9000
const TRY_AGAIN = 'That was not saved. Please try again.'
const TOO_LATE = 'It is too late to undo this.'

const rowsGone = () => new Promise((done) => { setTimeout(done, reducedMotion() ? 0 : ROW_LEAVE_MS) })

/** A message in the top bar, held for a while. */
function useMessage() {
  const [said, setSaid] = useState(null)
  useEffect(() => {
    if (!said) return undefined
    const timer = setTimeout(() => setSaid(null), HOLD_MS)
    return () => clearTimeout(timer)
  }, [said])
  const say = useCallback((text, { tone = 'good', action = null } = {}) => {
    setSaid((old) => ({ id: (old?.id ?? 0) + 1, text, tone, action }))
  }, [])
  return { said, say }
}

/**
 * How a decision is made on every page of the app (UEP-83): the server is
 * asked, the decided rows slide out, the list is read again, and a message
 * says what was done, with Undo where the server allows it. It is also kept
 * for History, My actions.
 *
 * @param {() => Promise<void>} reload
 * @returns {{ busy: boolean, leaving: object | null, message: React.ReactNode, say: Function,
 *   decide: (step: { call: () => Promise<{ text: string, undoUrl?: string }>, keys?: (string | number)[], way?: 'on' | 'back' }) => Promise<boolean>,
 *   undo: (action: import('../../lib/actionLog').LoggedAction) => Promise<void> }}
 */
export function useDecisions(reload) {
  const { said, say } = useMessage()
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(null)
  const reloadRef = useRef(reload)
  reloadRef.current = reload

  const decide = useCallback(async ({ call, keys = [], way = 'on' }) => {
    setBusy(true)
    try {
      const { text, undoUrl } = await call()
      const at = Date.now()
      const id = logAction({ label: text, undoUrl }, at)
      say(text, { action: undoUrl ? { id, at, undoUrl, status: 'open' } : null })
      setLeaving({ keys: new Set(keys), way })
      if (keys.length) await rowsGone()
      await reloadRef.current()
      return true
    } catch (err) {
      say(detailMessage(err, TRY_AGAIN), { tone: 'bad' })
      // Somebody else was first, or a part of it was done: show what is there now.
      if (err.response) await reloadRef.current()
      return false
    } finally {
      setLeaving(null)
      setBusy(false)
    }
  }, [say])

  const undo = useCallback(async (action) => {
    if (!canUndo(action)) {
      say(TOO_LATE, { tone: 'bad' })
      return
    }
    setBusy(true)
    try {
      await api.post(action.undoUrl)
      markAction(action.id, 'undone')
      say('Undone')
      await reloadRef.current()
    } catch (err) {
      const refused = err.response?.status === 409
      if (refused) markAction(action.id, 'refused')
      say(refused ? TOO_LATE : detailMessage(err, TRY_AGAIN), { tone: 'bad' })
    } finally {
      setBusy(false)
    }
  }, [say])

  const message = said && (
    <WorkToast key={said.id} tone={said.tone} busy={busy} holdMs={HOLD_MS} onUndo={said.action ? () => undo(said.action) : undefined}>
      <bdi>{said.text}</bdi>
    </WorkToast>
  )
  return { busy, leaving, message, say, decide, undo }
}
