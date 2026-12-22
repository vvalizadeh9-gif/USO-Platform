import { useEffect } from 'react'

const LAYERS = '[role="dialog"], [role="listbox"], [role="combobox"], [role="menu"]'

/** Esc while `active`, unless a layer above the page takes it. */
export function useEscape(active, onEscape) {
  useEffect(() => {
    if (!active) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !e.target.closest?.(LAYERS)) onEscape()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [active, onEscape])
}
