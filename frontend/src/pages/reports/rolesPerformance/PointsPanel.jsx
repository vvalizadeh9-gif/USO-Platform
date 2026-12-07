// "Points per item": a tick box (count it or not), the label and − value +.
// PM and Admin edit it and it is saved for everyone at once; everyone else
// reads it with every control disabled.
import Icon from '../../../components/Icon'
import { ITEM_LABELS, MAX_POINTS, MIN_POINTS } from './rankingModel'

const signed = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : '0')

function Item({ rule, canEdit, onChange }) {
  const label = ITEM_LABELS[rule.item_key]
  const set = (points) => onChange({ ...rule, points: Math.min(MAX_POINTS, Math.max(MIN_POINTS, points)) })
  const tone = !rule.enabled ? 'off' : rule.points < 0 ? 'neg' : 'pos'
  return (
    <div className="rk-item" data-on={rule.enabled ? '' : undefined}>
      <button type="button" className="rk-check" aria-pressed={rule.enabled} disabled={!canEdit}
        aria-label={`${rule.enabled ? 'Stop counting' : 'Count'} ${label}`}
        onClick={() => onChange({ ...rule, enabled: !rule.enabled })}>
        <Icon name="checkmark" size={16} />
      </button>
      <span className="rk-item-name">{label}</span>
      <button type="button" className="rk-step" disabled={!canEdit || rule.points <= MIN_POINTS}
        aria-label={`Fewer points for ${label}`} onClick={() => set(rule.points - 1)}>
        <Icon name="subtract" size={16} />
      </button>
      <b className="rk-points tnum" data-tone={tone}>{signed(rule.points)}</b>
      <button type="button" className="rk-step" disabled={!canEdit || rule.points >= MAX_POINTS}
        aria-label={`More points for ${label}`} onClick={() => set(rule.points + 1)}>
        <Icon name="add" size={16} />
      </button>
    </div>
  )
}

export default function PointsPanel({ rules, canEdit, onChange }) {
  return (
    <div className="rk-strip" role="group" aria-label="Points per item">
      <span className="rk-strip-label">Points per item</span>
      {rules.map((rule) => <Item key={rule.item_key} rule={rule} canEdit={canEdit} onChange={onChange} />)}
    </div>
  )
}
