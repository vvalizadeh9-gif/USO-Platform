import DetailsDrawer, { BreakdownSection, DrawerButtons } from '../../../components/insights-kit/DetailsDrawer'
import { fmtCount, unitWord } from '../../../components/insights-kit/format'
import { useFetch } from './hooks'
import { deeper, drillParams, namedNote, rootName, sectionsOf, siteListFor, sitesOf } from './model'
import SiteIds from './SiteIds'

/**
 * The sites behind one figure: their IDs first, then the figure broken down by
 * the next questions. A row of a breakdown opens that part, the path steps back, and the Excel file holds exactly the sites
 * counted at the top. `drill` is a selection of model.js;
 * `summary` is the dashboard's answer it was opened from.
 */
export default function DetailsPanel({ drill, setDrill, scope, summary, unit, onClose, onExport, exporting }) {
  const params = drillParams(drill, scope)
  const { data, error, fresh, reload } = useFetch('/drive-test/dashboard/drill', params)
  const shown = fresh ? data : null
  const path = [
    { key: 'root', name: rootName(drill.root, summary) },
    ...drill.filters.map(({ key, value, label }) => ({ key: `${key}:${value}`, name: label })),
  ]
  const into = (section, row) => setDrill(deeper(drill, section, row))
  const list = siteListFor(drill, scope, summary?.today.year)
  const footer = (onExport || list) && (
    <DrawerButtons onExport={onExport && (() => onExport(params))} exporting={exporting} main={list && 'Open site list'} to={list} />
  )
  return (
    <DetailsDrawer path={path} onClose={onClose} onStep={(i) => setDrill({ ...drill, filters: drill.filters.slice(0, i) })}
      summary={shown ? <Size {...shown.count} /> : error ? '' : 'Loading…'} footer={footer}>
      {error && <p role="alert">Could not load the details. <button type="button" className="ik-second-button" onClick={reload}>Try again</button></p>}
      {shown?.status_today_only && <p className="ik-quiet">The status is today&apos;s: past status cannot be rebuilt.</p>}
      {shown && <SiteIds key={path.map((step) => step.key).join('/')} sites={sitesOf(shown)} note={namedNote(shown, drill.root)} />}
      {shown && <Breakdown sections={shown.sections} unit={unit} onInto={into} />}
    </DetailsDrawer>
  )
}

function Size({ sites, villages }) {
  return <><b>{fmtCount(sites)}</b> {unitWord(sites, 'sites')}, <b>{fmtCount(villages)}</b> {unitWord(villages, 'villages')}</>
}

function Breakdown({ sections, unit, onInto }) {
  const filled = sectionsOf({ sections }, unit)
  if (!filled.length) return <p className="ik-quiet">Nothing more to break down.</p>
  return filled.map((section) => (
    <BreakdownSection key={section.key} title={section.title} format={fmtCount} rows={section.rows}
      onOpen={section.drillable ? (key) => onInto(section, section.rows.find((row) => row.key === key)) : undefined} />
  ))
}
