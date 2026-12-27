import InsightsPage from '../../components/insights-kit/InsightsPage'
import GlidingTabs from '../../components/work-kit/GlidingTabs'
import VillageWork from './VillageWork'
import { useVillages } from './useAcceptanceData'
import { useListPage } from './useListPage'
import { useVillageExport } from './useVillageExport'
import '../../styles/acceptance.css'

const AUTHORITIES = ['ICT', 'CRA'].map((name) => ({ value: name, label: name }))

/** My basket (UEP-82): the rejected villages a team has to recover, for one
 * authority at a time. */
export default function BasketPage() {
  const page = useListPage()
  const { url } = page
  const authority = url.get('authority').toUpperCase() === 'CRA' ? 'CRA' : 'ICT'
  const load = useVillages(authority, { q: page.q })
  const file = useVillageExport('basket', { authority, bucket: url.get('bucket'), q: page.query })
  const showAuthority = (name) => page.leave(() => {
    page.onDirty(false)
    page.onQuery('')
    url.open({ authority: name })
  })
  return (
    <InsightsPage title="My basket" className="av-page" {...file} find={{ hint: 'Village, code or site', value: page.query, onChange: page.onQuery }}
      switcher={<GlidingTabs label="Authority" value={authority} onChange={showAuthority} options={AUTHORITIES} />}>
      <VillageWork key={authority} authority={authority} load={load} title="My basket" {...page} />
      {page.layers}
    </InsightsPage>
  )
}
