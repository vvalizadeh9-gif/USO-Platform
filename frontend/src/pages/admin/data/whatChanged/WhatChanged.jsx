import { useMemo, useState } from 'react'
import Glyph from '../../../../components/insights-kit/Glyph'
import WordSwitch from '../../../../components/insights-kit/WordSwitch'
import { useAuth } from '../../../../context/AuthContext'
import { FEATURE as F, can } from '../../../../lib/access'
import { useReads } from '../../../../lib/useReads'
import { PageWait } from '../../kit/AdminPage'
import { useAdmin } from '../../kit/adminContext'
import { Find, Quiet } from '../../kit/parts'
import { getFile } from '../files'
import ByStage from './ByStage'
import PlaceList from './PlaceList'
import PlacePanel from './PlacePanel'
import Sum from './Sum'
import TypeLadder from './TypeLadder'
import { shortName } from './files'
import { ENTITIES, filterChanges, filterName, totalRow } from './model'
import '../../../../styles/what-changed.css'

const ALL = { kind: 'all', type: null, field: null, find: '' }
const TABS = [{ value: 'stage', label: 'By stage' }, { value: 'type', label: 'By type' }]

/** The number that was chosen in the totals. */
function Chip({ filter, onClear }) {
  const name = filterName(filter)
  if (!name) return null
  return <button type="button" className="wc-chip" aria-label={`Clear ${name}`} onClick={onClear}>{name}<Glyph name="close" size={12} /></button>
}

const emptyWords = (file, province) => {
  if (!file.previous) return 'The first CPM file. Nothing to compare it with yet.'
  return province ? 'Nothing changed in this province.' : 'This file is the same as the one before it.'
}

/** The totals of one file by type, and beside them every change. */
function ByType({ file, province, changes, tabs }) {
  const { fail } = useAdmin()
  const [entity, setEntity] = useState('site')
  const [filter, setFilter] = useState(ALL)
  const [open, setOpen] = useState(null)
  const show = (next, more) => { setEntity(next); setFilter({ ...ALL, ...more }) }
  const shown = useMemo(() => filterChanges(changes, { ...filter, entity }), [changes, filter, entity])
  const rows = file[ENTITIES.find((e) => e.value === entity).rows]
  const total = filter.type ? rows.find((r) => r.type === filter.type) : totalRow(rows)
  const params = Object.fromEntries(Object.entries({ ...filter, entity, province }).filter(([, v]) => v && v !== 'all'))
  const save = () => getFile(`/admin/cpm/comparisons/${file.id}/changes.xlsx`, `${shortName(file.filename)}_changes.xlsx`, params).catch(fail)
  return (
    <div className="wc-page">
      <section className="adm-card wc-totals" aria-label="Changes by type">
        {tabs}
        <TypeLadder file={file} entity={entity} chosen={filter} onPick={({ entity: next, ...more }) => show(next, more)} />
      </section>
      <section className="adm-card wc-list" aria-label="What changed, one by one">
        <div className="wc-head">
          <h2>{entity === 'site' ? 'Sites' : 'Villages'} that changed</h2>
          {changes.length > 0 && (
            <>
              <Chip filter={filter} onClear={() => setFilter(ALL)} />
              <span className="wc-gap" />
              <Find label={`Find a ${entity}`} placeholder={`Find a ${entity}`} value={filter.find} onChange={(find) => setFilter({ ...filter, find })} />
              <Quiet onClick={save}><Glyph name="download" size={16} />Excel</Quiet>
            </>
          )}
        </div>
        {file.previous && !filter.field && <Sum row={total} kind={filter.kind} onKind={(kind) => setFilter({ ...filter, kind })} />}
        <div className="wc-scroll" tabIndex={0} role="region" aria-label="All changes">
          {changes.length > 0
            ? <PlaceList key={`${entity}${JSON.stringify(filter)}`} changes={shown} entity={entity} onOpen={setOpen} onClear={() => setFilter(ALL)} />
            : <div className="wc-empty"><p>{emptyWords(file, province)}</p></div>}
        </div>
      </section>
      {open && <PlacePanel place={open} fileId={file.id} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** One file: its changed sites by stage first, and all its totals by type. */
function OneFile({ file, province, changes, sites, canAnswer, onSaved }) {
  const [tab, setTab] = useState('stage')
  if (!file.previous) return <ByType file={file} province={province} changes={changes} />
  const tabs = <WordSwitch small label="Show" options={TABS} value={tab} onChange={setTab} />
  return tab === 'stage' ? <ByStage sites={sites} canAnswer={canAnswer} tabs={tabs} onSaved={onSaved} /> : <ByType file={file} province={province} changes={changes} tabs={tabs} />
}

/** Admin > Data > What changed: a CPM file against the CPM file before it. */
export default function WhatChanged({ files, fileId, province, error, onRetry }) {
  const { user } = useAuth()
  const file = files?.find((f) => f.id === fileId) ?? files?.[0]
  const params = province ? { province } : {}
  const { data, error: refused, reload } = useReads(file ? ['changes', 'sites'].map((what) => ({ url: `/admin/cpm/comparisons/${file.id}/${what}`, params })) : [])
  if (!files) return <PageWait error={error} onRetry={onRetry} />
  if (!file) return <section className="adm-card wc-empty"><p>No CPM file yet</p></section>
  if (!data) return <PageWait error={refused} onRetry={reload} />
  return <OneFile key={`${file.id}${province}`} file={file} province={province} changes={data[0]} sites={data[1]} canAnswer={file === files[0] && can(user, F.CPM_CHANGE_REQUESTS, 'edit')} onSaved={reload} />
}
