import { useEffect, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Glyph from '../../components/insights-kit/Glyph'
import { useAuth } from '../../context/AuthContext'
import { AREA, canAccess } from '../../lib/access'
import { EXPLORER_PATH, myWorkPath, siteRecordPath } from '../../lib/explorerLinks'
import { canFileAcceptance } from '../../lib/roles'
import { usePageCrumb } from '../../shell/crumbs'
import { hasOpenVillage, lateText, stageName, stageOf } from './explorerModel'
import { lastListSearch } from './listModel'
import useListWalk from './useListWalk'

function StageBadge({ status }) {
  const stage = stageOf(status)
  const done = stage === 'done'
  return (
    <span className={`xp-badge${done ? ' is-done' : status.late_days ? ' is-late' : ''}`}>
      <Glyph name={done ? 'approved' : 'clock'} size={18} />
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

function Actions({ record, onHistory, onTakeAction }) {
  const { user } = useAuth()
  const isContractor = user?.role?.name === 'Contractor'
  const code = record.site_code
  const canFile = canFileAcceptance(user) && record.acceptance_started && hasOpenVillage(record.villages)
  return (
    <div className="xp-actions">
      <button type="button" className="ik-second-button" onClick={onHistory}><Glyph name="history" />Site history</button>
      {code && canAccess(user, AREA.ACCEPTANCE_WORKSPACE) && (
        <Link className="ik-second-button" to={myWorkPath({ q: code })}><Glyph name="work" />Open in My Work</Link>
      )}
      {onTakeAction && <button type="button" className="ik-main-button" onClick={onTakeAction}><Glyph name="tools" />Take action</button>}
      {code && canFile && (
        <Link className="ik-main-button" to={myWorkPath({ q: code, tab: isContractor ? 'your_move' : undefined })}><Glyph name="letter" />File letter</Link>
      )}
    </div>
  )
}

/** The title row of a site. Without a `record` yet, only the way back and the name. */
export default function SiteHeader({ siteId, record, onHistory, onTakeAction }) {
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
    <header className="ik-head xp-head" data-testid="page-header">
      <Link className="ik-icon-button" to={`${EXPLORER_PATH}${lastListSearch()}`} aria-label="Back to the list" title="Back to the list"><span className="xp-back"><Glyph name="arrow" size={24} /></span></Link>
      <h1 ref={titleRef} tabIndex={-1}><i>{title}</i></h1>
      {record && <StageBadge status={record.status} />}
      {walk && <Walk walk={walk} />}
      {record && <Actions record={record} onHistory={onHistory} onTakeAction={onTakeAction} />}
    </header>
  )
}
