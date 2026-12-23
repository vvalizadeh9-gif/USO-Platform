import { useEffect, useRef } from 'react'
import './reportRoute'

/**
 * The web component <uep-report-route> in a React page.
 * @param {{ rows: object[], technologies: string[], editable?: boolean, stage?: 'open' | 'leaving' | 'sent' | 'review', compact?: boolean,
 *   onPick?: (id: number | null) => void, onRemove?: (id: number) => void, onRetry?: (id: number) => void, onOpen?: (id: number) => void,
 *   onFiles?: (id: number, files: File[]) => void, onDownload?: () => void }} props
 *   compact: the result in one line, without the items.
 */
export default function ReportRoute({ rows, technologies, editable = false, stage = 'open', compact = false, onPick, onRemove, onRetry, onOpen, onFiles, onDownload }) {
  const ref = useRef(null)
  const latest = useRef({})
  latest.current = { onPick, onRemove, onRetry, onOpen, onFiles, onDownload }
  const canDownload = Boolean(onDownload)
  useEffect(() => {
    const el = ref.current
    const listeners = {
      'route-pick': (e) => latest.current.onPick?.(e.detail.id),
      'route-remove': (e) => latest.current.onRemove?.(e.detail.id),
      'route-retry': (e) => latest.current.onRetry?.(e.detail.id),
      'route-open': (e) => latest.current.onOpen?.(e.detail.id),
      'route-files': (e) => latest.current.onFiles?.(e.detail.id, e.detail.files),
      'route-download': () => latest.current.onDownload?.(),
    }
    Object.entries(listeners).forEach(([name, call]) => el.addEventListener(name, call))
    return () => Object.entries(listeners).forEach(([name, call]) => el.removeEventListener(name, call))
  }, [])
  useEffect(() => { ref.current.data = { rows, technologies, editable, stage, canDownload } }, [rows, technologies, editable, stage, canDownload])
  return <uep-report-route ref={ref} compact={compact ? '' : undefined} />
}
