import { useCallback, useMemo, useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import { InsightsFailed } from '../../components/insights-kit/PageStates'
import SortList from '../../components/work-kit/SortList'
import WorkBones from '../../components/work-kit/WorkBones'
import WorkCard, { EmptyNote } from '../../components/work-kit/WorkCard'
import { pressSort, sortedBy } from '../../components/work-kit/listSort'
import { useLoad } from '../../components/useLoad'
import { LetterNo, NameCell, SiteCell, TwoLines, VillageHead } from './AcceptanceBits'
import { fetchActions } from './api'
import Journey from './Journey'
import { markOf, whenOf } from './journeyModel'
import { useArrowKeys } from './useArrowKeys'
import { useDebounced } from './useDebounced'
import { countOf } from './words'

const SORTS = { when: (row) => row.at, name: (row) => row.village_name || row.village_code, site: (row) => row.site_code, what: (row) => row.title }

function WhatCell({ row }) {
  const { tone, icon } = markOf(row.kind)
  const small = row.letter ? <>Letter <LetterNo no={row.letter.no} /></> : row.note
  return <span className="av-act-what"><span className={`av-mark is-${tone}`}><Glyph name={icon} size={14} /></span><TwoLines small={small}>{row.title}</TwoLines></span>
}

const columnsFor = (onOpen) => [
  { key: 'when', label: 'When', className: 'av-c-when', cell: (row) => { const [day, time] = whenOf(row.at).split(', '); return <TwoLines small={row.day_only ? '' : time}>{day}</TwoLines> } },
  { key: 'name', label: 'Village', cell: (row, chosen) => <NameCell row={row} chosen={chosen} onOpen={() => onOpen(row)} /> },
  { key: 'site', label: 'Site ID', className: 'av-c-site', cell: (row) => <SiteCell row={row} /> },
  { key: 'what', label: 'What', className: 'av-c-what', cell: (row) => <WhatCell row={row} /> },
]

/** Everything one person did on this authority's villages, newest first, and
 * the whole journey of the chosen village at the right. */
export default function ActionsView({ authority, person, month, query, title, onClear }) {
  const q = useDebounced(query)
  const read = useCallback(() => fetchActions({ authority, person, month, q: q.trim() || undefined }), [authority, person, month, q])
  const { data, error, reload } = useLoad(read)
  const [sort, setSort] = useState({ key: '', dir: 1 })
  const [chosen, setChosen] = useState(null)
  const rows = useMemo(() => sortedBy(data?.rows ?? [], sort, SORTS), [data, sort])
  const row = rows.find((r) => r.id === chosen) ?? rows[0] ?? null
  const open = useCallback((next) => setChosen(next.id), [])
  const columns = useMemo(() => columnsFor(open), [open])
  useArrowKeys((way) => { const next = rows[rows.indexOf(row) + way]; if (next) open(next) })
  if (!data) return error ? <InsightsFailed what={title} onRetry={reload} /> : <WorkBones />
  return (
    <div className="wk-work av-actions">
      <WorkCard label={`What ${data.name} did`} head={(
        <header className="av-person"><h2>{data.name}</h2><p>{data.role}, {data.more ? `the newest ${rows.length} steps` : countOf(rows.length, 'step')}</p></header>
      )}>
        {rows.length
          ? <SortList label="Steps" rows={rows} rowKey={(r) => r.id} columns={columns} sort={sort} onSort={(key) => setSort((old) => pressSort(old, key, ['when']))} chosen={row?.id} onChoose={open} />
          : <EmptyNote icon={<Glyph name="history" size={28} />} title="Nothing in this time"><button type="button" className="ik-second-button" onClick={onClear}>Show all</button></EmptyNote>}
      </WorkCard>
      {row && (
        <WorkCard labelledBy="av-actor" head={<VillageHead id="av-actor" row={row} />}>
          <div className="wk-body" tabIndex={0} role="region" aria-label="Approval journey"><Journey key={row.village_id} villageId={row.village_id} person={data.name} /></div>
        </WorkCard>
      )}
    </div>
  )
}
