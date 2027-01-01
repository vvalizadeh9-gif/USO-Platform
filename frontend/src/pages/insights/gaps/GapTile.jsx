import CountUp from '../../../components/insights/CountUp'
import Glyph from '../../../components/insights-kit/Glyph'
import { fmtCount } from '../../../components/insights-kit/format'
import { useTip } from '../../../components/insights-kit/tip'
import { GAPS, partsOf, shareText } from './model'
/** One gap in three short lines: its name and number, a thin bar, and what it is counted from. */
export default function GapTile({ gapKey, figure, untested, onOpen }) {
  const tip = useTip(), { name, base: of, mojri } = GAPS[gapKey], { count, base, needs_look: unclear } = figure, T = count > 0 ? 'button' : 'div', parts = partsOf(gapKey, figure).filter((p) => p.n > 0)
  return (
    <T className="gp-row" data-gap={gapKey} {...(count > 0 && { type: 'button', onClick: onOpen })} {...tip({ title: name, rows: [...parts.map((p) => ({ label: p.label, value: fmtCount(p.n), share: shareText(p.n, base) })), ...(mojri && untested > 0 ? [{ label: 'Not drive-tested', value: fmtCount(untested) }] : [])] })}>
      <span className="gp-name">{name}</span><CountUp className="gp-n" value={count} format={fmtCount} duration={700} /><b>{shareText(count, base)}</b>{count > 0 && <Glyph name="chevron" size={14} />}
      <u>{parts.map((p) => <i key={p.mark} className={`is-${p.mark}`} style={{ flexGrow: p.n }} />)}</u>
      <small>of {fmtCount(base)} {of}{unclear > 0 && `, ${fmtCount(unclear)} unclear in file`}</small>
    </T>
  )
}
