// What an entry of the history looked like (UEP-93): the rows it had loaded,
// its figures and how far it was scrolled, so going back shows the same place.
// In memory only, and emptied with the held answers.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { onForget } from '../../api/heldAnswers'

const MOST = 120
const kept = new Map()
onForget(() => kept.clear())

const nameOf = (entry, name) => `${entry}|${name}`
function keep(key, value) {
  kept.delete(key)
  kept.set(key, value)
  if (kept.size > MOST) kept.delete(kept.keys().next().value)
}

/** A state that is there again when the person comes back to this entry.
 * @template T
 * @param {string} name @param {T} first
 * @returns {[T, React.Dispatch<React.SetStateAction<T>>]} */
export function useKept(name, first) {
  const key = nameOf(useLocation().key, name)
  const [value, setValue] = useState(() => (kept.has(key) ? kept.get(key) : first))
  useEffect(() => { keep(key, value) }, [key, value])
  return [value, setValue]
}

/** Gives the box that scrolls: its place returns with the entry. */
export function useKeptScroll(name = 'scroll') {
  const key = nameOf(useLocation().key, name)
  const box = useRef(null)
  useLayoutEffect(() => {
    if (box.current && kept.has(key)) box.current.scrollTop = kept.get(key)
  }, [key])
  const onScroll = useCallback((event) => keep(key, event.currentTarget.scrollTop), [key])
  return { ref: box, onScroll }
}
