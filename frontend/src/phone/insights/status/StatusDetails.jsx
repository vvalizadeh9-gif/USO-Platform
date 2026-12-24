import { amount, describer, panelFilters } from '../../../pages/insights/status/model'
import Details, { VillagesList } from '../../lists/Details'
import { useLayers } from '../../shell/history'
import { useRead } from '../../shell/useRead'

const sizeOf = ({ unit, villages, sites }) => (unit === 'sites'
  ? `${amount(sites, 'sites')}, ${amount(villages, 'villages')}` : `${amount(villages, 'villages')}, in ${amount(sites, 'sites')}`)

/**
 * The villages behind one figure of Status or of the map, or their list.
 * @param {{ view: { name: 'details' | 'list', drill: object }, scopeParams?: object, parent: string, file?: string }} props
 *   view.drill: a selection of the computer's panel; file: the name of its Excel.
 */
export default function StatusDetails({ view: { name, drill }, scopeParams = {}, parent, file = 'status-villages.xlsx' }) {
  const { openView } = useLayers(), { base, path = [] } = drill, isList = name === 'list'
  const params = { ...scopeParams, f: panelFilters({ base, path }) }, names = [drill.name, ...path.map((step) => step.name)]
  const read = useRead('/kpi/status/panel', params, !isList)
  const excel = { name: file, path: '/kpi/status/panel/villages.xlsx', params }
  if (isList) return <VillagesList title={names.at(-1)} parent={parent} path="/kpi/status/panel/villages" params={params} describe={describer(base)} file={excel} />
  const into = (key, row) => openView({ name: 'details', drill: { ...drill, path: [...path, { key, value: row.key, name: row.name }] } })
  return (
    <Details path={names} parent={parent} read={read} file={excel} sizeOf={sizeOf} onList={() => openView({ name: 'list', drill })}
      sectionsOf={({ sections }) => sections.map(({ key, title, rows }) => ({ key, title, rows: rows.map((row) => ({ key: row.key, name: row.label, n: row.count })), onOpen: (row) => into(key, row) }))} />
  )
}
