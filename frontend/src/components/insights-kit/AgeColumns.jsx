import { fmtCount } from './format'
import { useTip } from './tip'

/**
 * How long things have waited: one stacked column per age band.
 *
 * @param {{ bands: { key: string, name: string, short: string,
 *   parts: { mark: string, label: string, n: number }[] }[] }} props  parts: bottom first.
 */
export default function AgeColumns({ bands }) {
  const tipOf = useTip()
  const totals = bands.map((band) => band.parts.reduce((sum, part) => sum + part.n, 0))
  const most = Math.max(1, ...totals)
  return (
    <ol className="ik-ages">
      {bands.map((band, i) => (
        <li key={band.key} {...tipOf({ title: band.name, rows: band.parts.filter((p) => p.n).map((p) => ({ label: p.label, value: fmtCount(p.n), mark: p.mark })) })}>
          <span className="ik-stack">
            <b>{fmtCount(totals[i])}</b>
            <span className="ik-pile" style={{ height: `${(totals[i] / most) * 100}%` }} aria-hidden="true">
              {[...band.parts].reverse().map((part) => part.n > 0 && <i key={part.mark} className={`is-${part.mark}`} style={{ flexGrow: part.n }} />)}
            </span>
          </span>
          <span className="ik-mon">{band.short}</span>
        </li>
      ))}
    </ol>
  )
}
