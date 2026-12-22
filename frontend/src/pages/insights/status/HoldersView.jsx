import { useState } from 'react'
import InsightsCard, { Legend } from '../../../components/insights-kit/InsightsCard'
import { useFetch } from '../../drivetest/dashboard/hooks'
import CardState from './CardState'
import GroupField from './GroupField'
import HoldersTable from './HoldersTable'
import { holderWords, legendOf } from './model'

/** Who holds it: one line per province, contractor and so on, with what is
 * left at each stop. */
export default function HoldersView({ scopeParams, scope, own, by, groupOptions, onBy, onOpen }) {
  const { data, error, reload } = useFetch('/kpi/status/holders', { ...scopeParams, group_by: by })
  const [sort, setSort] = useState({ key: 'dt', dir: -1 })
  return (
    <InsightsCard area="holders" title="Not done yet" beside={<Legend items={legendOf(holderWords(own), () => true)} />}
      tools={<GroupField options={groupOptions} value={by} onChange={onBy} />}>
      {error || !data
        ? <CardState error={error} onRetry={reload} />
        : (
          <HoldersTable key={`${data.group_by} ${scopeParams.scope ?? ''}`} data={data} own={own} scopeParams={scopeParams}
            canUnfold={!own && data.group_by === 'province' && scope?.lens !== 'contractor'} sort={sort} onSort={setSort} onOpen={onOpen} />
        )}
    </InsightsCard>
  )
}
