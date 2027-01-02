import { formatNumber } from '../../../lib/numbers'
import { plural } from '../words'
import { PAGE_SIZE } from './usePages'

/** "1 to 10 of 41", Previous and Next. The line stands under every list.
 * @param {{ page: number, setPage: (page: number) => void, count: number }} props */
export default function Pager({ page, setPage, count }) {
  const end = Math.min(count, (page + 1) * PAGE_SIZE)
  return (
    <nav className="fx-pager" aria-label="Pages">
      <span aria-live="polite">{count > PAGE_SIZE ? `${formatNumber(page * PAGE_SIZE + 1)} to ${formatNumber(end)} of ${formatNumber(count)}` : plural(count, 'site')}</span>
      {count > PAGE_SIZE && <><button type="button" className="ik-second-button" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
      <button type="button" className="ik-second-button" disabled={end >= count} onClick={() => setPage(page + 1)}>Next</button></>}
    </nav>
  )
}
