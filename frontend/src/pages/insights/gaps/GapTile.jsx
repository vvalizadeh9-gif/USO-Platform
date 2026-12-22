import Glyph from '../../../components/insights-kit/Glyph'
import { fmtCount } from '../../../components/insights-kit/format'
import CountUp from '../../../components/insights/CountUp'
import Squares from './Squares'
import { GAPS, partsOf, scaleText, shareText } from './model'
import { usePartsTip } from './usePartsTip'

/**
 * One gap: its number, its share and its 100 squares. The whole tile opens
 * who holds it; a gap of 0 has nobody to show, so it is no button.
 *
 * @param {{ gapKey: string, figure: { count: number, base: number, needs_look?: number }, rows: number, onOpen: () => void }} props
 */
export default function GapTile({ gapKey, figure, rows, onOpen }) {
  const { name, base: baseName, rest, mojri } = GAPS[gapKey]
  const { count, base, needs_look: unclear } = figure
  const parts = partsOf(gapKey, figure)
  const { lit, squares, tile, clear } = usePartsTip(parts, base)
  const open = () => {
    clear()
    onOpen()
  }
  const button = count > 0 ? { type: 'button', onClick: open, ...tile } : {}
  const Tile = count > 0 ? 'button' : 'div'
  return (
    <Tile className="gaps-tile" data-gap={gapKey} {...button}>
      <span className="gaps-name">{name}{count > 0 && <i><Glyph name="chevron" size={16} /></i>}</span>
      <span className="gaps-figures">
        <CountUp className="gaps-number" value={count} format={fmtCount} duration={900} />{' '}
        <span><b>{shareText(count, base)}</b> of {mojri && 'all '}{fmtCount(base)} {baseName}</span>
      </span>
      <span className="gaps-squares" {...squares}><Squares parts={parts} rows={rows} lit={lit} /></span>
      <span className="gaps-key">
        <span><i className="ik-key is-rejected" />{scaleText(base)}</span>{' '}
        {unclear > 0 && <span><i className="ik-key is-waiting" /><span>{fmtCount(unclear)} unclear<span className="gaps-where"> in file</span></span></span>}
      </span>
      <span className="sr-only"> {rest}: {fmtCount(base - count)}.{count > 0 && ' Show who holds them'}</span>
    </Tile>
  )
}
