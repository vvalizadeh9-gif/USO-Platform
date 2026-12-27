import { useCallback, useEffect, useRef, useState } from 'react'
import { detailMessage } from '../../../lib/apiError'
import { isBusy, secondsLeft } from './intake'
import { sendFile, sendHeld } from './files'

/** Where each kind of file is checked. */
export const PREVIEWS = {
  cpm: '/admin/cpm/preview',
  work: '/data-import/batches',
  budget: '/budget/sources/preview',
  mojri: '/mojri/import/preview',
}

const IDLE = { phase: 'idle', file: null, kind: null, upload: null, preview: null, result: null, sent: 0, left: null, waited: 0, refused: '' }

/**
 * One file on its way in: sent, recognised, compared, decided and saved.
 * With `only`, a key of PREVIEWS, the kind is known. With `keepsDone` a finished
 * file stays on screen until it is put away. `onDone` runs when one is in.
 */
export default function useIntake({ only, keepsDone = false, onDone } = {}) {
  const [state, setState] = useState(IDLE)
  const current = useRef(null)
  const busy = isBusy(state.phase)
  const change = useCallback((more) => setState((s) => ({ ...s, ...more })), [])
  const enter = useCallback((phase, more) => change({ phase, waited: 0, ...more }), [change])

  // Only the seconds that passed are counted: nobody knows how long is left.
  useEffect(() => {
    if (!busy || state.phase === 'send') return undefined
    const from = Date.now()
    const count = setInterval(() => change({ waited: Math.floor((Date.now() - from) / 1000) }), 500)
    return () => clearInterval(count)
  }, [busy, state.phase, change])

  const clear = useCallback(() => {
    current.current?.abort()
    current.current = null
    setState(IDLE)
  }, [])

  useEffect(() => () => current.current?.abort(), [])

  const take = useCallback(async (file) => {
    if (!file) return
    current.current?.abort()
    const job = new AbortController()
    current.current = job
    const mine = () => current.current === job
    const from = Date.now()
    /** How the first request reports the file going up. */
    const sending = (next) => ({
      signal: job.signal,
      onUploadProgress: ({ loaded, total }) => {
        if (!mine() || !total) return
        const sent = Math.min(1, loaded / total)
        if (sent < 1) change({ sent, left: secondsLeft(sent, Date.now() - from) })
        else setState((s) => (s.phase === 'send' ? { ...s, phase: next, sent: 1, waited: 0 } : s))
      },
    })
    setState({ ...IDLE, phase: 'send', file })
    try {
      const found = only ? { kind: only } : await sendFile('/admin/files/recognise', file, {}, sending('read'))
      if (!mine()) return
      enter(only ? 'send' : 'compare', { kind: found.kind, upload: found.upload ?? null })
      const config = only ? sending('compare') : { signal: job.signal }
      const preview = await sendHeld(PREVIEWS[found.kind], file, found.upload, config)
      if (mine()) enter('review', { preview, sent: 1 })
    } catch (err) {
      if (mine()) setState({ ...IDLE, refused: `${file.name}: ${detailMessage(err, 'The file could not be read.')}` })
    }
  }, [only, change, enter])

  const saving = useCallback((on) => enter(on ? 'save' : 'review'), [enter])

  const finish = useCallback((result) => {
    if (keepsDone) enter('done', { result: result ?? null })
    else clear()
    onDone?.()
  }, [keepsDone, enter, clear, onDone])

  return { ...state, take, clear, saving, finish, changed: onDone }
}
