import DriveTestSubmitForm from '../../components/DriveTestSubmitForm'
import ReturnToCoordinatorForm from '../../components/ReturnToCoordinatorForm'
import TechTiles from '../../components/TechTiles'
import Icon from '../../components/Icon'
import { Fa, HistoryButton } from '../../components/work/parts'
import { formatDtDate, tehranDayOf, tehranTodayIso } from '../../lib/dtDate'
import { daysBetween } from '../../lib/dates'
import { formatNumber } from '../../lib/numbers'
import { typeLabel } from '../explorer/listModel'
import VillageChip from '../explorer/VillageChip'
import { dueOf } from './model'

/** Late in red, due within two days in a yellow pill, else grey. */
export function Due({ row }) {
  const due = dueOf(row)
  if (!due) return <span className="uw-none">—</span>
  return <span className={`mdt-due is-${due.tone}`}>{due.text}</span>
}

function Waiting({ row }) {
  const sent = tehranDayOf(row.submitted_at)
  const days = sent ? daysBetween(tehranTodayIso(), sent) : row.days_waiting
  return <span className="uw-muted">DT {formatDtDate(row.execution_date) || '—'} · waiting {formatNumber(days ?? 0)} d</span>
}

/** One list: Site ID, Province, Villages, Technology, then Due (To do) or
 * Status (Submitted). The whole row selects; the site ID is its button. */
export function SiteTable({ tab, rows, selectedId, onSelect }) {
  const todo = tab === 'todo'
  return (
    // On a phone the rows become cards (UEP-13 §3.15).
    <table className="uw-table uep-cardable mdt-table" aria-label={todo ? 'To do' : 'Submitted'}>
      <thead>
        <tr>
          <th scope="col">Site ID</th>
          <th scope="col">Province</th>
          <th scope="col" className="mdt-num">Villages</th>
          <th scope="col">Technology</th>
          <th scope="col">{todo ? 'Due' : 'Status'}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const chosen = r.work_item_id === selectedId
          return (
            <tr
              key={r.work_item_id}
              className={`is-selectable ${chosen ? 'is-chosen' : ''}`.trim()}
              onClick={(e) => !e.target.closest('button') && onSelect(r.work_item_id)}
            >
              <td>
                <span className="mdt-site">
                  <button
                    type="button" className="uw-site-id" aria-current={chosen ? 'true' : undefined}
                    onClick={() => onSelect(r.work_item_id)}
                  >
                    {r.site_code || `Site #${r.work_item_id}`}
                  </button>
                  {todo && r.status === 'sent_back' && <span className="mdt-sent-back">Sent back</span>}
                </span>
              </td>
              <td data-line="2"><Fa>{r.province || '—'}</Fa></td>
              <td data-line="2" className="mdt-num uw-num">{formatNumber(r.villages?.length ?? 0)}</td>
              <td data-line="3"><TechTiles technologies={r.requested_technologies} className="mdt-techs" /></td>
              <td data-line="1">{todo ? <Due row={r} /> : <Waiting row={r} />}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function PanelHeader({ row, children, onClose, onHistory }) {
  const facts = [
    typeLabel(row.site_type),
    row.on_air_date ? `On air ${formatDtDate(row.on_air_date)}` : null,
  ].filter(Boolean).join(' · ')
  return (
    <header className="mdt-panel-head">
      <div className="mdt-panel-title">
        <div className="mdt-panel-name">
          <h2>{row.site_code || `Site #${row.work_item_id}`}</h2>
          {children}
        </div>
        {facts && <p>{facts}</p>}
      </div>
      <HistoryButton siteCode={row.site_code} onClick={onHistory} />
      <button type="button" className="uw-icon-btn" aria-label="Close panel" onClick={onClose}>
        <Icon name="close" size={16} />
      </button>
    </header>
  )
}

function SiteFacts({ row }) {
  const villages = row.villages || []
  return (
    <>
      <div className="mdt-group">
        <h3>Target villages <span className="exp-count uw-num">{formatNumber(villages.length)}</span></h3>
        {villages.length ? (
          <ul className="mdt-chips" aria-label="Target villages">
            {villages.map((v) => <li key={v.id}><VillageChip village={v} /></li>)}
          </ul>
        ) : <span className="exp-none">No target villages</span>}
      </div>
      <div className="mdt-group">
        <h3>Technology</h3>
        <TechTiles technologies={row.requested_technologies} />
      </div>
      <hr className="mdt-rule" />
    </>
  )
}

/** A site still to drive test: what it covers, and the one field. */
export function ToDoPanel({ row, onClose, onHistory, onSubmit, onReturn }) {
  const sentBack = row.status === 'sent_back' && row.sent_back_comment
  return (
    <>
      <PanelHeader row={row} onClose={onClose} onHistory={onHistory}><Due row={row} /></PanelHeader>
      <DriveTestSubmitForm
        onAirDate={row.on_air_date}
        needsComment={row.status === 'sent_back'}
        villages={row.villages}
        keptVillageIds={row.ssv_kept}
        onSubmit={onSubmit}
        footer={<ReturnToCoordinatorForm onSubmit={onReturn} />}
      >
        {sentBack && (
          <div className="mdt-note" role="note">
            <Icon name="undo" size={16} />
            <span><strong>Sent back:</strong> {row.sent_back_comment}</span>
          </div>
        )}
        <SiteFacts row={row} />
      </DriveTestSubmitForm>
    </>
  )
}

/** A sent drive test: waiting for approval, and locked. */
export function SentPanel({ row, justSent, onClose, onHistory }) {
  return (
    <>
      <PanelHeader row={row} onClose={onClose} onHistory={onHistory}>
        <span className="mdt-due is-soon">Waiting for approval</span>
      </PanelHeader>
      <div className="mdt-sent">
        <SiteFacts row={row} />
        {justSent && <p className="mdt-sent-done" role="status">Sent for approval.</p>}
        <dl>
          <dt>Drive test date</dt>
          <dd>{formatDtDate(row.execution_date) || '—'}</dd>
          <dt>Sent</dt>
          <dd>{formatDtDate(tehranDayOf(row.submitted_at)) || '—'}</dd>
        </dl>
      </div>
      <p className="dtf-lock mdt-locked"><Icon name="locked" size={16} />Locked · the reviewer can send it back</p>
    </>
  )
}
