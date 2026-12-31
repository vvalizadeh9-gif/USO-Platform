import { useEffect } from 'react'

/** Left and right step the month (and follow the focus along the chart); Esc
 * clears the chosen line. Not while typing, in a list or in the panel. */
export function useBoardKeys({ paused, allYears, step, hasPick, clearPick }) {
  useEffect(() => {
    if (paused) return undefined
    const onKey = (e) => {
      if (e.defaultPrevented || e.target.closest?.('input, select, textarea, [role="listbox"], [role="dialog"], [role="combobox"]')) return
      if (e.key === 'Escape' && hasPick) clearPick()
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (!by || allYears) return
      e.preventDefault()
      step(by)
      const at = e.target.dataset?.month
      if (at != null) (e.target.closest('.ik-cols') ?? document).querySelector(`.ik-col[data-month="${Number(at) + by}"]`)?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [paused, allYears, step, hasPick, clearPick])
}
