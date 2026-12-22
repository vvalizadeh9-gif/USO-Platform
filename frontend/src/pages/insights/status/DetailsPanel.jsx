import { useEffect, useState } from 'react'
import DetailsDrawer, { BreakdownSection, DrawerButtons } from '../../../components/insights-kit/DetailsDrawer'
import VillageList from '../../../components/insights-kit/VillageList'
import { fmtCount } from '../../../components/insights-kit/format'
import { useFetch } from '../../drivetest/dashboard/hooks'
import { panelFilters, unitWord } from './model'

/**
 * The villages behind one figure of Status, broken down by who and why. A row
 * opens that part, the path steps back, and the village list and the Excel
 * file hold exactly the villages counted at the top, once each.
 *
 * @param {{ drill: { name: string, base: {key: string, value: string}[], path?: {key: string, value: string, name: string}[] },
 *   setDrill: (drill: object) => void, scopeParams: object, onClose: () => void,
 *   onExport?: (params: object) => void, exporting: boolean }} props
 */
export default function DetailsPanel({ drill, setDrill, scopeParams, onClose, onExport, exporting }) {
  const [listing, setListing] = useState(false)
  const steps = drill.path ?? []
  const params = { ...scopeParams, f: panelFilters({ base: drill.base, path: steps }) }
  const { data, error, fresh, reload } = useFetch('/kpi/status/panel', params)
  useEffect(() => setListing(false), [drill])
  const shown = fresh ? data : null
  const path = [{ key: 'root', name: drill.name }, ...steps.map((step) => ({ key: `${step.key}:${step.value}`, name: step.name }))]
  const into = (key, row) => setDrill({ ...drill, path: [...steps, { key, value: row.key, name: row.label }] })
  return (
    <DetailsDrawer path={path} onClose={onClose} onStep={(i) => setDrill({ ...drill, path: steps.slice(0, i) })}
      summary={shown ? <Size {...shown} /> : error ? '' : 'Loading…'}
      footer={(
        <DrawerButtons onExport={onExport && (() => onExport(params))} exporting={exporting} back={listing}
          main={listing ? 'Back to details' : 'Open village list'} onMain={() => setListing(!listing)} />
      )}>
      {error && <p role="alert">Could not load the details. <button type="button" className="ik-second-button" onClick={reload}>Try again</button></p>}
      {listing
        ? <VillageList path="/kpi/status/panel/villages" params={params} describe={describer(drill.base)} />
        : shown && <Breakdown sections={shown.sections} onInto={into} />}
    </DetailsDrawer>
  )
}

/** Sites first where the page counts sites. */
function Size({ unit, villages, sites }) {
  const part = (n, word) => <><b>{fmtCount(n)}</b> {unitWord(n, word)}</>
  return unit === 'sites'
    ? <>{part(sites, 'sites')}, {part(villages, 'villages')}</>
    : <>{part(villages, 'villages')}, in {part(sites, 'sites')}</>
}

function Breakdown({ sections, onInto }) {
  if (!sections.length) return <p className="ik-quiet">Nothing more to break down.</p>
  return sections.map(({ key, title, rows }) => (
    <BreakdownSection key={key} title={title} format={fmtCount}
      rows={rows.map((row) => ({ key: row.key, name: row.label, n: row.count }))}
      onOpen={(value) => onInto(key, rows.find((row) => row.key === value))} />
  ))
}

/** Reads one village for the list: what is open at the chosen stop, or where
 * it stands at every step. */
function describer(base) {
  const column = base.find(({ key }) => key === 'col').value
  const stop = ['dt', 'ict', 'cra'].includes(column) ? column : null
  return (village) => ({
    code: village.village_id,
    site: village.site_id,
    days: stop ? village[`${stop}_days`] : null,
    note: stop ? village[`${stop}_reason`] ?? village[`${stop}_status`] : standing(village),
  })
}

const OPEN_TESTS = ['Ongoing', 'Problematic', 'Not started']
function standing({ dt_status: dt, ict_status: ict, cra_status: cra }) {
  if (dt === 'Done') return `ICT ${ict.toLowerCase()} · CRA ${cra.toLowerCase()}`
  return OPEN_TESTS.includes(dt) ? `Drive test ${dt.toLowerCase()}` : dt
}
