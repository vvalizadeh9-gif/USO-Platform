import { useAuth } from '../../../context/AuthContext'
import { canCompare } from '../../../lib/roles'
import {
  KINDS, STOPS, groupOf, groupOptions, holderWords, legendOf, measureOf, measuresFor, membersOf, parseScope, scopeText, totalsOf,
} from '../../../pages/insights/status/model'
import { Totals } from '../../kit/Figures'
import { ActiveFilters } from '../../lists/Filters'
import { changed, useLayers, useSearch } from '../../shell/history'
import { Loaded } from '../../shell/States'
import { useRead } from '../../shell/useRead'
import { totalRow } from '../shared/FlowPages'
import Report from '../shared/Report'
import StatusDetails from './StatusDetails'
import { HoldersPage, NationalPage, StopPage } from './StatusPages'

/** The views of the computer's address, as pages. */
const PAGE_OF_TAB = { why: 'dt', holders: 'holders', national: 'national' }

/** Whose work is shown, one choice at a time; the server says what each role
 * may choose. @returns {import('../../lists/Filters').Field[]} */
function scopeFields(lenses, scope) {
  if (!lenses) return []
  const field = (key, label, all, members) => ({ key, label, alone: true, value: scope?.lens === key ? scope.key : '', options: [{ value: '', label: all }, ...members] })
  if (lenses.selectable) return KINDS.map(({ value, label }) => field(value, label, 'All', membersOf(lenses, value, scope?.lens === value ? scope : null)))
  const contractors = (lenses.contractors ?? []).map((name) => ({ value: name, label: name }))
  return contractors.length ? [field('contractor', 'Contractor working there', 'My area', contractors)] : []
}
/** The one field that was chosen, or everything. */
function scopeAfter(changes, scope) {
  const chosen = Object.entries(changes).find(([, value]) => value)
  if (chosen) return { lens: chosen[0], key: chosen[1] }
  return scope && scope.lens in changes ? null : scope
}

/** Status on a phone: how far the villages are, why the rest is not done, who
 * holds it, and everyone against the country. */
export default function StatusReport() {
  const { user } = useAuth(), own = user.role?.name === 'Contractor'
  const [params, write] = useSearch(), { view, openView } = useLayers()
  const scope = parseScope(params.get('scope')), scopeParams = scope ? { scope: scopeText(scope) } : {}
  const read = useRead('/kpi/status', scopeParams), { data } = read
  const fields = scopeFields(useRead('/kpi/lenses', {}, !own).data, scope)
  if (view) return <StatusDetails parent="/reports/status" view={view} scopeParams={scopeParams} />

  const set = (changes, options) => write(changed(params, changes), options)
  const open = (drill) => openView({ name: 'details', drill })
  const onFields = (changes) => set({ scope: scopeText(scopeAfter(changes, scope)) })
  const options = data ? groupOptions(data.groupings, scope) : []
  const group = { scopeParams, own, options, by: groupOf(params.get('by') ?? params.get('breakdown'), options, scope), onBy: (by) => set({ by, breakdown: null }) }
  // A coordinator or regional manager may look at one contractor in their area; a contractor at nobody.
  const canOpen = (by) => canCompare(user) || (!own && by === 'contractor')
  const page = (key, label, draw) => ({ key, label, draw: () => <Loaded read={read}>{draw}</Loaded> })
  const pages = [
    page('totals', 'Totals', () => (
      <div className="pn-fit"><section className="pn-card pn-grow">
        <Totals rows={totalsOf(data.chain, own).map((total) => totalRow(total, (key) => open({ name: total.name, base: [{ key: 'col', value: key }] })))} />
      </section></div>
    )),
    ...STOPS.map((stop) => page(stop.key, stop.key.toUpperCase(), () => <StopPage stop={stop} column={data.columns[stop.key]} own={own} onOpen={open} />)),
    page('holders', 'Holders', () => (
      <HoldersPage {...group} stopKey={params.get('stop')} onStop={(stop) => set({ stop })} onOpen={open} legend={legendOf(holderWords(own), () => true)} />
    )),
    page('national', own ? 'Provinces' : 'National', () => (
      <NationalPage {...group} measure={measureOf(params.get('measure'), own)} measures={measuresFor(own)} onMeasure={(measure) => set({ measure })}
        onMember={(by, key) => canOpen(by) && (() => set({ scope: scopeText({ lens: by, key }), page: 'totals', tab: null }, { push: true }))} />
    )),
  ]
  return (
    <Report title="Status" pages={pages} start={PAGE_OF_TAB[params.get('tab')]} fields={fields} onFields={onFields} file={{ title: 'Status', note: scope ? data?.scope.label : 'One row for each village', name: 'status-villages.xlsx', path: '/kpi/status.xlsx', params: scopeParams }}
      switcher={scope && <ActiveFilters fields={fields} onChange={onFields} />} />
  )
}
