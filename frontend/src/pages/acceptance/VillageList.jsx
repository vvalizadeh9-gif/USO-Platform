import { useMemo } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import NumberStrip from '../../components/work-kit/NumberStrip'
import SearchField from '../../components/work-kit/SearchField'
import ShareBar from '../../components/work-kit/ShareBar'
import SortList from '../../components/work-kit/SortList'
import WorkCard, { EmptyNote } from '../../components/work-kit/WorkCard'
import { NameCell, SiteCell, StatusCell, TechCells } from './AcceptanceBits'
import { CONTRACTOR, MTN, RETURNED, TEAM, statusOf } from './villageModel'

/** The days matter to whoever has to act, so they turn red only for them. */
const isUrgent = (row, viewer) => viewer !== MTN && row.over_sla && !row.with_others && row.status_bucket !== 'waiting' && !row.in_validation

const COLUMNS = {
  name: { key: 'name', label: 'Village', cell: (row, chosen, { onOpen }) => <NameCell row={row} chosen={chosen} onOpen={() => onOpen(row)} /> },
  site: { key: 'site', label: 'Site', className: 'av-c-site', cell: (row) => <SiteCell row={row} /> },
  contractor: { key: 'contractor', label: 'Contractor', className: 'av-c-who', cell: (row) => <bdi>{row.contractor}</bdi> },
  techs: { key: 'techs', label: 'Technology', className: 'av-c-tech', sortable: false, cell: (row) => <TechCells techs={row.techs} /> },
  status: { key: 'status', label: 'Status', className: 'av-c-status', cell: (row, _chosen, { authority, viewer }) => <StatusCell {...statusOf(row, authority, viewer)} /> },
  days: { key: 'days', label: 'Days', className: 'av-c-days', cell: (row, _chosen, { viewer }) => <span className={isUrgent(row, viewer) ? 'is-late' : undefined}>{row.days_in_basket}</span> },
}
const columnsFor = (viewer) => ['name', 'site', viewer === MTN && 'contractor', 'techs', 'status', 'days'].filter(Boolean).map((key) => COLUMNS[key])

function emptyTitle({ narrowed, viewer }) {
  if (narrowed) return 'No village matches'
  return viewer === TEAM || viewer === CONTRACTOR ? 'Nothing to do' : 'No open villages'
}

/**
 * The villages at the left: their numbers, which filter them, a search, and
 * the sorted list.
 * @param {{ authority: string, viewer: string, rows: object[], parts: object[], total: number, part: string, onPart: (part: string) => void,
 *   query: string, onQuery: (q: string) => void, narrowed: boolean, onClear: () => void, chosen: number | null,
 *   onOpen: (row: object) => void, sort: object, onSort: (key: string) => void, leaving: object | null }} props
 */
export default function VillageList({
  authority, viewer, rows, parts, total, part, onPart, query, onQuery, narrowed, onClear, chosen, onOpen, sort, onSort, leaving,
}) {
  const columns = useMemo(() => columnsFor(viewer).map((column) => ({
    ...column, cell: (row, isChosen) => column.cell(row, isChosen, { authority, viewer, onOpen }),
  })), [authority, viewer, onOpen])
  return (
    <WorkCard label="Villages" head={(
      <>
        <NumberStrip label="Show villages" total={total} parts={parts} value={part} onChange={onPart} />
        {viewer !== TEAM && <ShareBar parts={parts} />}
        <div className="wk-tools">
          <SearchField hint="Village, code or site" value={query} onChange={onQuery} />
          {part === RETURNED && (
            <button type="button" className="ik-chip" onClick={() => onPart('')}><span>Returned villages</span><Glyph name="close" size={14} /><span className="sr-only">, show all</span></button>
          )}
        </div>
      </>
    )}>
      {rows.length ? (
        <SortList label="Villages" rows={rows} rowKey={(row) => row.village_id} columns={columns} sort={sort} onSort={onSort}
          chosen={chosen} onChoose={onOpen} leaving={leaving} />
      ) : (
        <EmptyNote icon={<Glyph name={narrowed ? 'search' : 'tick'} size={28} />} title={emptyTitle({ narrowed, viewer })}>
          {narrowed && <button type="button" className="ik-second-button" onClick={onClear}>Show all</button>}
        </EmptyNote>
      )}
    </WorkCard>
  )
}
