import { formatNumber } from '../../lib/numbers'
import Symbol from '../kit/Symbol'
import { useLayers } from '../shell/history'

/** The foot of a list: what its file holds, and the way to it.
 * @param {{ file: import('../shell/ExportSheet').ExportFile, count?: number, unit?: string }} props */
export default function ExportButton({ file, count, unit }) {
  const { openSheet } = useLayers()
  const what = count == null ? '' : ` ${formatNumber(count)} ${count === 1 && unit?.endsWith('s') ? unit.slice(0, -1) : unit}`
  return (
    <button type="button" className="pn-main" onClick={() => openSheet({ name: 'export', file })}>
      <Symbol name="download" size={22} />Export{what}
    </button>
  )
}
