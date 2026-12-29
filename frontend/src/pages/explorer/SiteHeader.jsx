import { useEffect, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Glyph from '../../components/insights-kit/Glyph'
import { EXPLORER_PATH, siteRecordPath } from '../../lib/explorerLinks'
import { usePageCrumb } from '../../shell/crumbs'
import { lateText, stageName, stageOf } from './explorerModel'
import { lastListSearch } from './listModel'
import TitleRow from './TitleRow'
import useListWalk from './useListWalk'

function StageBadge({ status }) {
  const stage = stageOf(status)
  const done = stage === 'done'
  return (
    <span className={`xp-badge${done ? ' is-done' : status.late_days ? ' is-late' : ''}`}>
      <Glyph name={done ? 'approved' : 'clock'} size={14} />
      {stageName(stage)}{status.late_days ? `, ${lateText(status.late_days)}` : ''}
    </span>
  )
}

/** The sites around this one in the list. The step replaces the address, so
 * the browser's Back still returns to the list. */
function Walk({ walk }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  const button = (key, label) => (
    <button key={key} type="button" className="ik-icon-button" disabled={!walk[key]} aria-label={label} title={label}
      ref={(el) => { if (el && state?.walk === key && !el.dataset.met) { el.dataset.met = 'true'; el.focus() } }}
      onClick={() => navigate(siteRecordPath(walk[key].id), { replace: true, state: { walk: key } })}>
      <Glyph name={key === 'previous' ? 'left' : 'right'} />
    </button>
  )
  return (
    <div className="xp-walk" role="group" aria-label="Sites in the list">
      {button('previous', 'Previous site')}{button('next', 'Next site')}
    </div>
  )
}

/** The next step: a page of its own, or a panel over this one. */
function NextStep({ step, onOpen }) {
  if (step.to) return <Link className="ik-main-button" to={step.to}>{step.label}<Glyph name="arrow" size={14} /></Link>
  return <button type="button" className="ik-main-button" onClick={onOpen}>{step.label}</button>
}

function Actions({ onHistory, onCorrect, step, onStep }) {
  return (
    <div className="xp-actions">
      <button type="button" className="ik-second-button" onClick={onHistory}><Glyph name="history" />Site history</button>
      {onCorrect && <button type="button" className="ik-second-button" onClick={onCorrect}><Glyph name="edit" />Modify record</button>}
      {step && <NextStep step={step} onOpen={onStep} />}
    </div>
  )
}

/** The title row of a site. Without a `record` yet, only the way back and the name. */
export default function SiteHeader({ siteId, record, onHistory, onCorrect, step, onStep }) {
  const { state } = useLocation()
  const walk = useListWalk(siteId)
  const title = record?.site_code || `Site #${siteId}`
  const titleRef = useRef(null)
  const walked = Boolean(state?.walk)
  usePageCrumb(title)
  useEffect(() => {
    if (!walked) titleRef.current?.focus({ preventScroll: true })
  }, [walked])
  return (
    <TitleRow className="xp-head">
      <Link className="ik-round" to={`${EXPLORER_PATH}${lastListSearch()}`} aria-label="Back to the list" title="Back to the list"><Glyph name="back" /></Link>
      <h1 ref={titleRef} tabIndex={-1}><i>{title}</i></h1>
      {record && <StageBadge status={record.status} />}
      {walk && <Walk walk={walk} />}
      {record && <Actions onHistory={onHistory} onCorrect={onCorrect} step={step} onStep={onStep} />}
    </TitleRow>
  )
}
