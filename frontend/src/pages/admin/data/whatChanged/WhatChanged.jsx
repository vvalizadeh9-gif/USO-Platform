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
import Decide from './Decide'
import PlaceList from './PlaceList'
import PlacePanel from './PlacePanel'
import Totals from './Totals'
import { shortName } from './files'
import { filterChanges, filterName } from './model'
import '../../../../styles/what-changed.css'

const ALL = { kind: 'all', type: null, field: null, find: '' }
const VIEWS = [{ value: 'decide', label: 'To decide' }, { value: 'all', label: 'All changes' }]

/** The number that was chosen in the totals. */
function Chip({ filter, onClear }) {
  const name = filterName(filter)
  if (!name) return null
  return <button type="button" className="wc-chip" aria-label={`Clear ${name}`} onClick={onClear}>{name}<Glyph name="close" size={12} /></button>
}

const emptyWords = (file, province) => {
  if (!file.previous) return 'This is the first CPM file, so there is nothing to compare it with.'
  return province ? 'Nothing changed in this province.' : 'This file is the same as the one before it.'
}

/** The totals of one file, and beside them what waits for an answer and every change. */
function OneFile({ file, province, changes, waiting, onDecided }) {
  const { fail } = useAdmin()
  const [entity, setEntity] = useState('site')
  const [filter, setFilter] = useState(ALL)
  const [open, setOpen] = useState(null)
  const [view, setView] = useState('decide')
  const isDeciding = view === 'decide' && waiting.length > 0
  const show = (next, more) => { setEntity(next); setFilter({ ...ALL, ...more }); setView('all') }
  const shown = useMemo(() => filterChanges(changes, { ...filter, entity }), [changes, filter, entity])
  const params = Object.fromEntries(Object.entries({ ...filter, entity, province }).filter(([, v]) => v && v !== 'all'))
  const save = () => getFile(`/admin/cpm/comparisons/${file.id}/changes.xlsx`, `${shortName(file.filename)}_changes.xlsx`, params).catch(fail)
  return (
    <div className="wc-page">
      <section className="adm-card wc-totals" aria-label="Totals">
        <Totals file={file} entity={entity} chosen={isDeciding ? null : filter} onEntity={show} onPick={({ entity: next, ...more }) => show(next, more)} />
      </section>
      <section className="adm-card wc-list" aria-label="What changed, one by one">
        <div className="wc-head">
          {waiting.length > 0 ? <WordSwitch small label="List" options={VIEWS} value={isDeciding ? 'decide' : 'all'} onChange={setView} /> : <h2>{entity === 'site' ? 'Sites' : 'Villages'} that changed</h2>}
          {!isDeciding && changes.length > 0 && (
            <>
              <Chip filter={filter} onClear={() => setFilter(ALL)} />
              <span className="wc-gap" />
              <Find label={`Find a ${entity}`} placeholder={`Find a ${entity}`} value={filter.find} onChange={(find) => setFilter({ ...filter, find })} />
              <Quiet onClick={save}><Glyph name="download" size={16} />Excel</Quiet>
            </>
          )}
        </div>
        {isDeciding ? <Decide waiting={waiting} onDone={onDecided} /> : (
          <div className="wc-scroll" tabIndex={0} role="region" aria-label="All changes">
            {changes.length > 0
              ? <PlaceList key={`${entity}${JSON.stringify(filter)}`} changes={shown} entity={entity} onOpen={setOpen} onClear={() => setFilter(ALL)} />
              : <div className="wc-empty"><p>{emptyWords(file, province)}</p></div>}
          </div>
        )}
      </section>
      {open && <PlacePanel place={open} fileId={file.id} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** The answers the newest file still waits for; with a province, those of its sites. */
function useWaiting(isNewest, province, changes) {
  const { user } = useAuth()
  const { data, reload } = useReads(isNewest && can(user, F.CPM_CHANGE_REQUESTS, 'edit') ? [{ url: '/admin/cpm/change-requests' }] : [])
  const sites = new Set((changes ?? []).map((c) => c.site_code))
  return { waiting: (data?.[0] ?? []).filter((c) => !province || sites.has(c.site_code)), reload }
}

/** Admin > Data > What changed: a CPM file against the CPM file before it. */
export default function WhatChanged({ files, fileId, province, error, onRetry }) {
  const file = files?.find((f) => f.id === fileId) ?? files?.[0]
  const { data, error: refused, reload } = useReads(file ? [{ url: `/admin/cpm/comparisons/${file.id}/changes`, params: province ? { province } : {} }] : [])
  const { waiting, reload: askAgain } = useWaiting(Boolean(file) && file === files[0], province, data?.[0])
  if (!files) return <PageWait error={error} onRetry={onRetry} />
  if (!file) return <section className="adm-card wc-empty"><p>No CPM file came in yet. The first one is what the next is compared with.</p></section>
  if (!data) return <PageWait error={refused} onRetry={reload} />
  return <OneFile key={file.id} file={file} province={province} changes={data[0]} waiting={waiting} onDecided={() => { reload(); askAgain() }} />
}
