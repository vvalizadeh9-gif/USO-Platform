// Whether the letter viewer is shown on the validation pages (UEP-39),
// remembered per user in this browser.
import { useCallback, useState } from 'react'

const keyFor = (userId) => `uep.validation.letter.${userId}`

function read(userId) {
  try {
    return localStorage.getItem(keyFor(userId)) !== 'hidden'
  } catch {
    return true
  }
}

export function useLetterPanel(userId) {
  const [shown, setShown] = useState(() => read(userId))
  const set = useCallback((next) => {
    setShown(next)
    try {
      localStorage.setItem(keyFor(userId), next ? 'shown' : 'hidden')
    } catch { /* no storage: the choice lasts for this visit */ }
  }, [userId])
  const show = useCallback(() => set(true), [set])
  const toggle = useCallback(() => set(!shown), [set, shown])
  return { shown, show, toggle }
}
