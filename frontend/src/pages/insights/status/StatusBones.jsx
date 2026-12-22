import { STOPS } from './model'

/** Grey shapes in the page's own layout, while the first figures load. */
export default function StatusBones() {
  const bone = (key, area = '') => <div key={key} className={`ik-card ik-bones ${area}`.trim()}><i /><i /></div>
  return (
    <>
      <div className="ik-totals st-totals" style={{ '--lead-n': 3 }}>{['total', 'air', 'done', 'approvals'].map((key) => bone(key))}</div>
      <div className="st-stops">{STOPS.map(({ key }) => bone(key, 'is-stop'))}</div>
      <p className="sr-only" role="status">Loading Status</p>
    </>
  )
}
