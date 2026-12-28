import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import SelectField from '../../components/insights-kit/SelectField'
import GlidingTabs from '../../components/work-kit/GlidingTabs'
import ActionsView from './ActionsView'
import HistoryView from './HistoryView'
import { AllOrOne, ByLetterLink, ClearButton } from './PageFilters'
import VillageWork from './VillageWork'
import { ANY_MONTH, monthOptions } from './historyModel'
import { usePeople, useVillages } from './useAcceptanceData'
import { useListPage } from './useListPage'
import { useVillageExport } from './useVillageExport'
import { MTN, READER, RETURNED, viewerOf } from './villageModel'
import '../../styles/acceptance.css'

const VIEWS = [{ value: 'todo', label: 'To do' }, { value: 'history', label: 'History' }]
const months = [ANY_MONTH, ...monthOptions(new Date())]

/** Home's "Returned" row opens ICT; when nothing was returned there, CRA's
 * returned villages open instead. */
function useReturnedOnCra({ authority, url, data }) {
  const navigate = useNavigate()
  const none = authority === 'ICT' && url.get('bucket') === RETURNED && data && !data.rows.some((row) => row.returned)
  useEffect(() => { if (none) navigate(`/filing/cra?bucket=${RETURNED}`, { replace: true }) }, [none, navigate])
}

/** ICT results and CRA results (UEP-82): what the authority answered on every
 * village, what happens with the rejected ones, and every letter filed before. */
export default function ResultsPage({ authority }) {
  const page = useListPage()
  const { url, leave } = page
  const title = `${authority} results`
  const isHistory = url.get('view') === 'history'
  const contractor = url.get('contractor')
  const load = useVillages(authority, { q: page.q, contractor }, !isHistory)
  const [filingQuery, setFilingQuery] = useState(url.get('hq'))
  const onFilingQuery = (hq) => { setFilingQuery(hq); url.set({ hq, filing: '' }) }
  const file = useVillageExport(isHistory ? 'history' : 'todo', isHistory
    ? { authority, month: url.get('month') || months[0].value, status: url.get('status'), q: filingQuery }
    : { authority, bucket: url.get('bucket'), contractor_id: contractor, q: page.query })
  useReturnedOnCra({ authority, url, data: isHistory ? null : load.data })

  const showView = (view) => leave(() => {
    page.onDirty(false)
    page.onQuery('')
    setFilingQuery('')
    url.open(view === 'history' ? { view } : {})
  })
  const person = url.get('by')
  const people = usePeople(authority, isHistory)
  const viewer = viewerOf(load.data?.can)
  const isMtn = viewer === MTN
  const filters = isHistory
    ? <>
        {(person || url.get('month')) && <ClearButton onClear={() => url.set({ by: '', month: '', filing: '' })} />}
        <AllOrOne label="Done by" all="Done by anyone" options={people} value={person} onChange={(by) => url.set({ by, filing: '' })} />
        <SelectField label="Month" options={months} value={url.get('month') || months[0].value} changed={Boolean(url.get('month'))} onChange={(month) => url.set({ month: month === months[0].value ? '' : month, filing: '' })} />
      </>
    : isMtn && (
      <>
        {contractor && <ClearButton onClear={() => url.set({ contractor: '' })} />}
        <AllOrOne label="Contractor" all="All contractors" options={load.data.contractors} value={contractor} onChange={(id) => url.set({ contractor: id })} />
      </>
    )
  return (
    <InsightsPage title={title} className="av-page" {...(isHistory && person ? {} : file)}
      find={isHistory ? { hint: 'Village, code, site or letter', value: filingQuery, onChange: onFilingQuery } : { hint: 'Village, code or site', value: page.query, onChange: page.onQuery }}
      switcher={<GlidingTabs label="View" value={isHistory ? 'history' : 'todo'} onChange={showView} options={VIEWS} />}
      filters={<>{filters}{(isHistory || viewer !== READER) && <ByLetterLink authority={authority} />}</>}>
      {isHistory && person
        ? <ActionsView key={person} authority={authority} person={person} month={url.get('month') || months[0].value} query={filingQuery} title={title} onClear={() => { onFilingQuery(''); url.set({ month: '' }) }} />
        : isHistory
        ? <HistoryView authority={authority} url={url} title={title} query={filingQuery} onQuery={onFilingQuery} onDirty={page.onDirty} leave={leave} say={page.say} />
        : <VillageWork authority={authority} load={load} title={title} {...page} />}
      {page.layers}
    </InsightsPage>
  )
}
