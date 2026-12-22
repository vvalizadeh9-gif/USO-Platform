import CountUp from './CountUp'
import GlidingTabs from './GlidingTabs'

const ALL = 'all'

/**
 * The numbers of a list; each one filters it, and pressing it again shows all
 * (UEP-82).
 *
 * @param {{ label: string, total: number, value: string, onChange: (key: string) => void,
 *   parts: { key: string, name: string, count: number, tone?: string, late?: boolean }[] }} props
 *   value: the chosen part's key, '' for all. tone: a wk-tone-* name.
 */
export default function NumberStrip({ label, total, parts, value, onChange }) {
  const cell = ({ key, name, count, tone, late }) => ({
    value: key,
    className: late && count > 0 ? 'is-late' : undefined,
    label: <><b><CountUp value={count} /></b><span>{tone && <i className={`wk-key is-${tone}`} />}{name}</span></>,
  })
  return (
    <GlidingTabs look="strip" label={label} value={value || ALL}
      options={[{ key: ALL, name: 'All', count: total }, ...parts].map(cell)}
      onChange={(key) => onChange(key === ALL || key === value ? '' : key)} />
  )
}
