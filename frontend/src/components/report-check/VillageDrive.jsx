import { useEffect, useRef } from 'react'
import './villageDrive'

/**
 * The web component <uep-village-drive> in a React page.
 * @param {{ rows: object[], technologies: string[], editable?: boolean, night?: boolean, compact?: boolean, driveRef?: React.MutableRefObject<HTMLElement>,
 *   onPick?: (id: number | null) => void, onRemove?: (id: number) => void, onOpen?: (id: number) => void, onFiles?: (id: number, files: File[]) => void }} props
 *   compact: the road without the table.
 *   driveRef: for `play`, the end of the story.
 */
export default function VillageDrive({ rows, technologies, editable = false, night = false, compact = false, driveRef, onPick, onRemove, onOpen, onFiles }) {
  const own = useRef(null)
  const ref = driveRef ?? own
  const latest = useRef({})
  latest.current = { onPick, onRemove, onOpen, onFiles }
  useEffect(() => {
    const el = ref.current
    const listeners = {
      'drive-pick': (e) => latest.current.onPick?.(e.detail.id),
      'drive-remove': (e) => latest.current.onRemove?.(e.detail.id),
      'drive-open': (e) => latest.current.onOpen?.(e.detail.id),
      'drive-files': (e) => latest.current.onFiles?.(e.detail.id, e.detail.files),
    }
    Object.entries(listeners).forEach(([name, call]) => el.addEventListener(name, call))
    return () => Object.entries(listeners).forEach(([name, call]) => el.removeEventListener(name, call))
  }, [ref])
  useEffect(() => { ref.current.data = { rows, technologies, editable, night } }, [ref, rows, technologies, editable, night])
  return <uep-village-drive ref={ref} compact={compact ? '' : undefined} />
}
