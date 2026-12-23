import DetailsDrawer, { BreakdownSection, DrawerButtons } from '../../../components/insights-kit/DetailsDrawer'
import { fmtCount, unitWord } from '../../../components/insights-kit/format'
import { useFetch } from './hooks'
import { ROOTS, drillParams, rowName, siteListFor } from './model'

/**
 * The sites behind one figure, broken down by the next questions. A row opens
 * that part, the path steps back, and the Excel file holds exactly the sites
 * counted at the top. `drill` is a selection of model.js.
 */
export default function DetailsPanel({ drill, setDrill, scope, currentYear, unit, onClose, onExport, exporting }) {
  const params = drillParams(drill, scope)
  const { data, error, fresh, reload } = useFetch('/drive-test/dashboard/drill', params)
  const shown = fresh ? data : null
  const path = [
    { key: 'root', name: ROOTS[drill.root].name },
    ...drill.filters.map(({ key, value, label }) => ({ key: `${key}:${value}`, name: label })),
  ]
  const into = (section, row) => setDrill({
    ...drill, filters: [...drill.filters, { key: section.key, value: row.key, label: rowName(section.key, row) }],
  })
  const list = siteListFor(drill, scope, currentYear)
  const footer = (onExport || list) && (
    <DrawerButtons onExport={onExport && (() => onExport(params))} exporting={exporting} main={list && 'Open site list'} to={list} />
  )
  return (
    <DetailsDrawer path={path} onClose={onClose} onStep={(i) => setDrill({ ...drill, filters: drill.filters.slice(0, i) })}
      summary={shown ? <Size {...shown.count} /> : error ? '' : 'Loading…'} footer={footer}>
      {error && <p role="alert">Could not load the details. <button type="button" className="ik-second-button" onClick={reload}>Try again</button></p>}
      {shown?.status_today_only && <p className="ik-quiet">The status is today&apos;s: past status cannot be rebuilt.</p>}
      {shown && <Breakdown sections={shown.sections} unit={unit} onInto={into} />}
    </DetailsDrawer>
  )
}

function Size({ sites, villages }) {
  return <><b>{fmtCount(sites)}</b> {unitWord(sites, 'sites')}, <b>{fmtCount(villages)}</b> {unitWord(villages, 'villages')}</>
}

function Breakdown({ sections, unit, onInto }) {
  const filled = sections
    .map((section) => ({ ...section, rows: section.rows.filter((row) => row.sites > 0 || row[unit] > 0) }))
    .filter((section) => section.rows.length > 0)
  if (!filled.length) return <p className="ik-quiet">Nothing more to break down.</p>
  return filled.map((section) => (
    <BreakdownSection key={section.key} title={section.title} format={fmtCount}
      rows={section.rows.map((row) => ({ key: row.key, name: rowName(section.key, row), n: row[unit] }))}
      onOpen={section.drillable ? (key) => onInto(section, section.rows.find((row) => row.key === key)) : undefined} />
  ))
}
