import { useCallback, useState } from 'react'

const STORAGE_KEY = 'uep_home_waves'

const readPaused = () => {
  try { return localStorage.getItem(STORAGE_KEY) === 'paused' } catch { return false }
}

/** Whether the lines on Home's band rest. Remembered in this browser: Home is
 * opened many times a day, and who stops them wants them stopped. */
export default function useHomeWaves() {
  const [paused, setPaused] = useState(readPaused)
  const toggle = useCallback(() => setPaused((was) => {
    try { localStorage.setItem(STORAGE_KEY, was ? 'moving' : 'paused') } catch { /* Storage blocked: for this visit. */ }
    return !was
  }), [])
  return [paused, toggle]
}
