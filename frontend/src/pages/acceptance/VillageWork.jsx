import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import { ROW_LEAVE_MS } from '../../components/work-kit/SortList'
import WorkBones from '../../components/work-kit/WorkBones'
import { pressSort, sortedBy } from '../../components/work-kit/listSort'
import { useHomeData } from '../../shell/HomeData'
import { useArrowKeys } from './useArrowKeys'
import { useReasonBook } from './useAcceptanceData'
import VillageCard from './VillageCard'
import VillageList from './VillageList'
import { savedWords } from './savedWords'
import { SORT_VALUES, TEAM, rowAfter, rowBeside, rowsInPart, statusParts, teamParts, viewerOf } from './villageModel'

const FROM_LARGEST = ['days']
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

/** The open village. While its form holds typed work it stays open, also when
 * a filter or a search takes it out of the list. */
function useChosenRow(rows, wanted, dirty) {
  const last = useRef(null)
  const listed = (id) => rows.find((row) => row.village_id === id)
  const row = dirty && last.current ? listed(last.current.village_id) ?? last.current : listed(wanted) ?? rows[0] ?? null
  useEffect(() => { last.current = row }, [row])
  return row
}

/**
 * The villages at the left and the chosen one at the right (UEP-82): ICT
 * results, CRA results and My basket.
 *
 * @param {{ authority: string, load: ReturnType<typeof import('../../components/useLoad').useLoad>, url: ReturnType<typeof import('./useUrlState').useUrlState>,
 *   query: string, onQuery: (q: string) => void, title: string, dirty: boolean, onDirty: (dirty: boolean) => void,
 *   leave: (run: () => void) => void, say: { good: Function, bad: Function } }} props
 */
export default function VillageWork({ authority, load, url, query, onQuery, title, dirty, onDirty, leave, say }) {
  const { data, error, reload } = load
  const home = useHomeData()
  const book = useReasonBook(authority)
  const viewer = viewerOf(data?.can)
  const part = url.get('bucket')
  const [sort, setSort] = useState({ key: '', dir: 1 })
  const [leaving, setLeaving] = useState(null)
  const [edition, setEdition] = useState(0)
  const headingRef = useRef(null)

  const all = data?.rows
  const rows = useMemo(() => sortedBy(rowsInPart(all ?? [], part, viewer), sort, SORT_VALUES), [all, part, viewer, sort])
  const row = useChosenRow(rows, Number(url.get('village')) || null, dirty)
  const at = rows.findIndex((r) => r.village_id === row?.village_id)
  const parts = useMemo(
    () => (viewer === TEAM ? teamParts(all ?? []) : statusParts(data?.buckets, authority, viewer)),
    [viewer, all, data?.buckets, authority],
  )
  const total = viewer === TEAM ? all?.length ?? 0 : parts.reduce((sum, p) => sum + p.count, 0)

  const { set } = url
  const open = useCallback((next) => leave(() => { onDirty(false); set({ village: next.village_id }) }), [leave, onDirty, set])
  const step = (way) => { const next = rowBeside(rows, row, way); if (next && row) open(next) }
  useArrowKeys(step)

  const onSaved = async (done) => {
    say.good(savedWords(row, done, { book, viewer }))
    const moves = !done.comment && done.act !== 'owner'
    const next = moves ? rowAfter(rows, row) : null
    if (moves) {
      setLeaving({ keys: new Set([row.village_id]), way: 'on' })
      await wait(ROW_LEAVE_MS)
    }
    onDirty(false)
    if (next) set({ village: next.village_id })
    await reload()
    setLeaving(null)
    if (!next) setEdition((n) => n + 1)
    home?.reload?.()
    if (moves) headingRef.current?.focus({ preventScroll: true })
  }

  // The list stands while a new answer fails; the reason is said once.
  const failedAgain = Boolean(data) && error
  useEffect(() => { if (failedAgain) say.bad(failedAgain) }, [failedAgain, say])

  if (!data) return error ? <InsightsFailed what={title} onRetry={reload} /> : <WorkBones />
  const narrowed = Boolean(part || query || url.get('contractor'))
  return (
    <div className="wk-work">
      <VillageList authority={authority} viewer={viewer} rows={rows} parts={parts} total={total}
        part={part} onPart={(key) => set({ bucket: key })} query={query} onQuery={onQuery}
        narrowed={narrowed} onClear={() => { onQuery(''); set({ bucket: '', contractor: '', q: '' }) }}
        chosen={at < 0 ? null : row.village_id} onOpen={open} leaving={leaving}
        sort={sort} onSort={(key) => setSort((old) => pressSort(old, key, FROM_LARGEST))} />
      <VillageCard authority={authority} row={row} at={at} total={rows.length} viewer={viewer} book={book} edition={edition}
        onStep={step} onDirty={onDirty} onSaved={onSaved} onFailed={say.bad} headingRef={headingRef} />
    </div>
  )
}
