// The board's clock: plays from the first step to the last at 1.8 s a step.
// Under reduced motion nothing plays and the board opens on the last step.
import { useCallback, useEffect, useState } from 'react'
import { prefersReducedMotion } from '../shared/model'
import { STEP_MS } from './rankingModel'

/**
 * `count` steps; `initial` is a step a shared link named (opens paused there).
 * Returns { step, playing, toggle, jump }.
 */
export default function usePlayback(count, initial = null) {
  const last = count - 1
  const [state, setState] = useState(() => {
    if (initial != null) return { step: Math.min(initial, last), playing: false }
    return prefersReducedMotion() ? { step: last, playing: false } : { step: 0, playing: true }
  })

  useEffect(() => {
    if (!state.playing) return undefined
    const timer = setInterval(() => {
      setState((s) => (s.step >= last ? { step: last, playing: false } : { step: s.step + 1, playing: s.step + 1 < last }))
    }, STEP_MS)
    return () => clearInterval(timer)
  }, [state.playing, last])

  const toggle = useCallback(() => {
    setState((s) => {
      if (s.playing) return { ...s, playing: false }
      return s.step >= last ? { step: 0, playing: true } : { ...s, playing: true }
    })
  }, [last])
  const jump = useCallback((step) => setState({ step, playing: false }), [])
  return { ...state, toggle, jump }
}
