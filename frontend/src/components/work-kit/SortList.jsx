import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Glyph from '../insights-kit/Glyph'
import TickBox from './TickBox'
import { useRowGlide } from './useRowGlide'

/** The first rows, drawn as the page opens: about one screen. The rest of the
 * first part follows without blocking, so a long list does not freeze. */
const FIRST = 30
/** Rows are drawn in parts of this size as the list is scrolled. */
const CHUNK = 80
const NEAR_END = 400

/** How long a decided row takes to slide out; the page drops it after. */
export const ROW_LEAVE_MS = 320

function HeadCell({ column, sort, onSort }) {
  if (column.sortable === false) return <th scope="col" className={column.className}>{column.label}</th>
  const on = sort.key === column.key
  const order = !on ? 'none' : sort.dir < 0 ? 'descending' : 'ascending'
  return (
    <th scope="col" className={column.className} aria-sort={order}>
      <button type="button" onClick={() => onSort(column.key)}>
        {column.label}
        <span className={`wk-way${on ? ' is-on' : ''}${on && sort.dir > 0 ? ' is-up' : ''}`}><Glyph name="chevron" size={14} /></span>
      </button>
    </th>
  )
}

const always = () => true

/** How many rows to draw: a first part, more when the end comes near, and
 * always as far as the chosen row. */
function useGrowing(count, chosenAt, onNearEnd) {
  const [limit, setLimit] = useState(FIRST)
  useEffect(() => { startTransition(() => setLimit((now) => Math.max(now, CHUNK))) }, [])
  const shown = Math.min(count, Math.max(limit, chosenAt + CHUNK / 2))
  const onScroll = useCallback((e) => {
    const el = e.currentTarget
    if (el.scrollHeight - el.scrollTop - el.clientHeight > NEAR_END) return
    if (shown < count) setLimit(shown + CHUNK)
    else onNearEnd?.()
  }, [shown, count, onNearEnd])
  return { shown, onScroll }
}

/**
 * The sortable list of a work page (UEP-82): a header that stays in view, one
 * chosen row, tick boxes when `ticks` is given, rows that glide on a filter or
 * a sort and slide out when they are decided.
 *
 * @template Row
 * @param {{ label: string, rows: Row[], rowKey: (row: Row) => string | number,
 *   columns: { key: string, label: React.ReactNode, className?: string, sortable?: boolean, cell: (row: Row, chosen: boolean) => React.ReactNode }[],
 *   sort: { key: string, dir: 1 | -1 }, onSort: (key: string) => void,
 *   chosen?: string | number | null, onChoose?: (row: Row) => void,
 *   ticks?: Set<string | number>, onTick?: (row: Row) => void, onTickAll?: () => void, tickName?: (row: Row) => string, canTick?: (row: Row) => boolean, isPart?: (row: Row) => boolean,
 *   leaving?: { keys: Set<string | number>, way: 'on' | 'back' } | null, onNearEnd?: () => void, empty?: string, foot?: React.ReactNode }} props
 *   canTick: the rows that have a box, all of them when it is not given. isPart: a ticked row of which only a part is chosen. empty: said when no row is left.
 *   foot: table rows with the totals, which stay in view at the bottom.
 *   leaving: the decided rows; 'on' slides them right, 'back' left. Drop them from `rows` after ROW_LEAVE_MS.
 */
export default function SortList({
  label, rows, rowKey, columns, sort, onSort, chosen = null, onChoose,
  ticks, onTick, onTickAll, tickName, canTick = always, isPart, leaving = null, onNearEnd, empty, foot,
}) {
  const boxRef = useRef(null)
  const chosenAt = useMemo(() => rows.findIndex((row) => rowKey(row) === chosen), [rows, rowKey, chosen])
  const { shown, onScroll } = useGrowing(rows.length, chosenAt, onNearEnd)
  const visible = rows.slice(0, shown)
  useRowGlide(boxRef, visible.map(rowKey).join())
  useEffect(() => {
    if (chosen != null) boxRef.current?.querySelector('.is-chosen')?.scrollIntoView?.({ block: 'nearest' })
  }, [chosen])
  const open = ticks ? rows.filter(canTick) : []
  const ticked = open.filter((row) => ticks.has(rowKey(row))).length

  return (
    <div ref={boxRef} className="wk-rows" onScroll={onScroll}>
      <table aria-label={label}>
        <thead>
          <tr>
            {ticks && (
              <th scope="col" className="wk-c-tick">
                <TickBox label="Select all" checked={ticked > 0 && ticked === open.length} some={ticked > 0 && ticked < open.length} disabled={!open.length} onChange={onTickAll} />
              </th>
            )}
            {columns.map((column) => <HeadCell key={column.key} column={column} sort={sort} onSort={onSort} />)}
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => {
            const key = rowKey(row)
            const isChosen = key === chosen
            const isTicked = Boolean(ticks?.has(key))
            const gone = leaving?.keys.has(key) ? ` is-leaving-${leaving.way}` : ''
            return (
              <tr key={key} data-row-key={key} className={`${isChosen || isTicked ? 'is-chosen' : ''}${gone}`.trim() || undefined}
                onClick={onChoose && !isChosen ? () => onChoose(row) : undefined}>
                {ticks && (
                  <td className="wk-c-tick">
                    {canTick(row) && <TickBox label={`Select ${tickName(row)}`} checked={isTicked} some={Boolean(isTicked && isPart?.(row))} onChange={() => onTick(row)} />}
                  </td>
                )}
                {columns.map((column) => <td key={column.key} className={column.className}>{column.cell(row, isChosen)}</td>)}
              </tr>
            )
          })}
        </tbody>
        {foot && <tfoot>{foot}</tfoot>}
      </table>
      {empty && !rows.length && <p className="wk-none">{empty}</p>}
    </div>
  )
}
