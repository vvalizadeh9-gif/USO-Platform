// Undo by not sending yet.
//
// A decision is held in the browser for HOLD_MS with a message offering Undo;
// only when the hold runs out is it sent. Nothing decided ever has to be
// rolled back on the server. A held decision is never dropped: closing the tab
// sends it at once with `keepalive`, and so does leaving the page.
import { useCallback, useEffect, useRef, useState } from 'react'
import { sendNow, sendReview } from './api'

export const HOLD_MS = 6000

let seq = 0

/**
 * `hold({ text, path, body, onDone, onUndo, onFail })` holds one decision;
 * `text` is what the message says meanwhile. The newest one that can still be
 * taken back is `held`.
 */
export function useDeferredSend() {
  const [entries, setEntries] = useState([])
  const timers = useRef(new Map())
  const open = useRef(new Map())

  const settle = useCallback((id) => {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    open.current.delete(id)
    setEntries((list) => list.filter((e) => e.id !== id))
  }, [])

  const commit = useCallback(async (id) => {
    const entry = open.current.get(id)
    if (!entry || entry.sending) return
    entry.sending = true
    clearTimeout(timers.current.get(id))
    setEntries((list) => list.map((e) => (e.id === id ? { ...e, sending: true } : e)))
    try {
      await entry.onDone?.(await sendReview(entry.path, entry.body))
    } catch (err) {
      entry.onFail?.(err)
    } finally {
      settle(id)
    }
  }, [settle])

  const hold = useCallback((request) => {
    const id = ++seq
    const entry = { id, sending: false, ...request }
    open.current.set(id, entry)
    timers.current.set(id, setTimeout(() => commit(id), HOLD_MS))
    setEntries((list) => [...list, entry])
  }, [commit])

  const undo = useCallback((id) => {
    const entry = open.current.get(id)
    if (!entry || entry.sending) return
    entry.onUndo?.()
    settle(id)
  }, [settle])

  // The page is going away: whatever is still held is sent now.
  useEffect(() => {
    const pending = open.current
    const flush = () => {
      for (const entry of pending.values()) if (!entry.sending) sendNow(entry.path, entry.body)
      pending.clear()
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      for (const id of [...pending.keys()]) commit(id)
    }
  }, [commit])

  return { held: entries.at(-1) ?? null, hold, undo }
}
