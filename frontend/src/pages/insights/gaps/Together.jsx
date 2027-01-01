import { useTip } from '../../../components/insights-kit/tip'
import { fmtCount } from '../../../components/insights-kit/format'
import { shareText } from './model'

/** Every drive-tested village once: one thin bar and one line of names. */
export default function Together({ data, onOpen }) {
  const tip = useTip(), { gaps } = data, all = gaps.pending_ict.base, ict = gaps.ict_remained.count, cra = gaps.cra_remained.count, both = Math.max(0, gaps.pending_ict.count - ict)
  const parts = [['ok', 'Accepted by both', all - ict - cra - both], ['ict', 'Only ICT is missing', ict, 'ict_remained'], ['both', 'Both are missing', both], ['cra', 'Only CRA is missing', cra, 'cra_remained']]
  return (
    <section className="ik-card tg-card" aria-labelledby="tg-title">
      <header><h2 id="tg-title">Each village counted once</h2>{both > 0 && <p>{fmtCount(both)} villages are in both ICT pending and CRA pending</p>}</header>
      <div className="tg-bar" role="img" aria-label={parts.map(([, name, n]) => `${name} ${fmtCount(n)}`).join(', ')}>{parts.map(([key, name, n]) => n > 0 && <i key={key} className={`is-${key}`} style={{ flexGrow: n }} {...tip({ title: name, rows: [{ label: 'Villages', value: fmtCount(n), share: shareText(n, all) }] })} />)}</div>
      <p className="tg-names">{parts.map(([key, name, n, gap]) => { const T = gap && n ? 'button' : 'span'; return <T key={key} {...(T === 'button' && { type: 'button', onClick: () => onOpen(gap) })}><i className={`is-${key}`} />{name}<b>{fmtCount(n)}</b><small>{shareText(n, all)}</small></T> })}</p>
    </section>
  )
}
