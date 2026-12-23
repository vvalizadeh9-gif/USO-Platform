import { useState } from 'react'
import { formatNumber } from '../../lib/numbers'
import './report-check.css'

const withUnit = (value, unit) => (unit === '%' ? `${formatNumber(value)}%` : `${formatNumber(value)} ${unit}`)
const resultOf = (c) => (c.value == null ? 'no samples' : withUnit(c.value, c.unit))

function Criterion({ criterion: c }) {
  return (
    <div role="listitem" className={`rc-row${c.ok ? '' : ' is-failed'}`}>
      <span>{c.label}<small>{c.note ?? c.rule}</small></span>
      <span><b>{resultOf(c)}</b><small>{c.ok ? 'Passed' : 'Failed'}, needs {withUnit(c.limit, c.unit)}</small></span>
    </div>
  )
}

/**
 * The Resolution 283 result of one report (UEP-85): one line, what failed with
 * its value and limit, and every criterion on request.
 * @param {{ check: object | null, name: string }} props  name: the village, for screen readers
 */
export default function ReportCheck({ check, name }) {
  const [open, setOpen] = useState(false)
  if (!check) return <p className="rc rc-quiet">Not checked. It was sent before UEP checked Resolution 283.</p>
  const failed = check.criteria.filter((c) => !c.ok)
  return (
    <div className="rc">
      <p className="rc-head">
        <b className={`rc-result is-${check.status}`}>{failed.length ? `${failed.length} of ${check.total} failed` : `${check.passed} of ${check.total} passed`}</b>
        <button type="button" className="rc-more" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} the Resolution 283 results of ${name}`} onClick={() => setOpen(!open)}>
          {open ? 'Hide results' : 'Show results'}
        </button>
      </p>
      {!open && failed.length > 0 && (
        <div role="list" className="rc-rows">{failed.map((c) => <Criterion key={c.label} criterion={c} />)}</div>
      )}
      {check.warnings.map((text) => <p key={text} className="rc-warning">{text}</p>)}
      {open && (
        <>
          <div role="list" className="rc-rows">{check.criteria.map((c) => <Criterion key={c.label} criterion={c} />)}</div>
          <p className="rc-quiet">Not in the report: {check.missing.join(', ')}.</p>
        </>
      )}
    </div>
  )
}
