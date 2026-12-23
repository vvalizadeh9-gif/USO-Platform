import { useEffect, useRef, useState } from 'react'
import { formatBytes } from '../../lib/numbers'
import './report-check.css'

const SPOKEN_EVERY_MS = 10000

function timeLeft(seconds) {
  if (!Number.isFinite(seconds)) return ''
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} s left`
  return `${Math.round(seconds / 60)} min left`
}

/** "8.8 of 25.3 MB": the unit once when both have the same. */
function ofTotal(sent, size) {
  const [part, total] = [formatBytes(sent), formatBytes(size)]
  const unit = total.slice(total.indexOf(' '))
  return `${part.endsWith(unit) ? part.slice(0, -unit.length) : part} of ${total}`
}

/** A report on its way: how much has arrived, live, and for a screen reader
 * every ten seconds.
 * @param {{ report: import('./useReportUploads').Report }} props */
export default function UploadLine({ report }) {
  const { state, sent = 0, size, secondsLeft } = report
  const percent = state === 'checking' ? 100 : Math.floor((sent / Math.max(size, 1)) * 100)
  const words = {
    waiting: `Waiting, ${formatBytes(size)}`,
    sending: [`${percent}%`, ofTotal(sent, size), timeLeft(secondsLeft)].filter(Boolean).join(', '),
    checking: 'Uploaded. Checking Resolution 283',
  }[state]
  const latest = useRef(words)
  latest.current = words
  const [spoken, setSpoken] = useState('')
  useEffect(() => {
    const timer = setInterval(() => setSpoken(latest.current), SPOKEN_EVERY_MS)
    return () => clearInterval(timer)
  }, [])
  return (
    <span className={`rc-upload is-${state}`}>
      <small>{words}</small>
      <progress max="100" value={percent} aria-label={`Upload of ${report.name}`} />
      <span className="sr-only" role="status">{spoken}</span>
    </span>
  )
}
