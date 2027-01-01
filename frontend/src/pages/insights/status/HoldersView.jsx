import { useState } from 'react'
import InsightsCard, { Legend } from '../../../components/insights-kit/InsightsCard'
import WordSwitch from '../../../components/insights-kit/WordSwitch'
import { useFetch } from '../../drivetest/dashboard/hooks'
import CardState from './CardState'
import GroupField from './GroupField'
import HoldersTable from './HoldersTable'
import { holderWords, legendOf } from './model'

export default function HoldersView({ scopeParams, scope, own, by, groupOptions, onBy, onOpen }) {
  const [age, setAge] = useState('all')
  const params = age === 'all' ? scopeParams : { ...scopeParams, age }
  const { data, error, reload } = useFetch('/kpi/status/holders', { ...params, group_by: by })
  const [sort, setSort] = useState({ key: 'dt', dir: -1 })
  const open = (drill) => onOpen(age === 'all' ? drill : { ...drill, name: `${drill.name}, over 6 months`, base: [...drill.base, { key: 'age', value: age }] })
  return (
    <InsightsCard area="holders" title="Not done yet" beside={<Legend items={legendOf(holderWords(own), () => true)} />}
      tools={(
        <>
          <WordSwitch small label="Waited" options={[{ value: 'all', label: 'All' }, { value: 'gt_6m', label: 'Over 6 months' }]} value={age} onChange={setAge} />
          <GroupField options={groupOptions} value={by} onChange={onBy} />
        </>
      )}>
      {error || !data ? <CardState error={error} onRetry={reload} /> : (
        <HoldersTable key={`${data.group_by} ${age} ${scopeParams.scope ?? ''}`} data={data} own={own} scopeParams={params}
          canUnfold={!own && data.group_by === 'province' && scope?.lens !== 'contractor'} sort={sort} onSort={setSort} onOpen={open} />
      )}
    </InsightsCard>
  )
}
