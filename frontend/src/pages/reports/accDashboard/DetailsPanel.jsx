import { useEffect, useState } from 'react'
import DetailsDrawer, { BreakdownSection, DrawerButtons } from '../../../components/insights-kit/DetailsDrawer'
import { fmtCount } from '../../../components/insights-kit/format'
import { useFetch } from '../../drivetest/dashboard/hooks'
import VillageList from './VillageList'
import { amount, drillParams, rowName } from './model'

/**
 * The villages behind one figure, broken down by the next questions. A row
 * opens that part, the path steps back, and the village list and the Excel
 * file hold exactly the villages counted at the top.
 *
 * `drill` is { root, base, name, stream, path, period?, today? } (model.js).
 */
export default function DetailsPanel({ drill, setDrill, scope, unit, onClose, onExport, exporting }) {
  const [listing, setListing] = useState(false)
  const params = drillParams(drill, scope)
  const { data, error, fresh, reload } = useFetch('/acceptance/dashboard/drill', params)
  useEffect(() => setListing(false), [drill])
  const shown = fresh ? data : null
  const path = [{ key: 'root', name: drill.name }, ...drill.path.map((step) => ({ key: `${step.key}:${step.value}`, name: step.name }))]
  const into = (section, row) => setDrill({
    ...drill, path: [...drill.path, { key: section.key, value: row.key, name: rowName(section.key, row, drill.stream) }],
  })

  return (
    <DetailsDrawer path={path} onClose={onClose} onStep={(i) => setDrill({ ...drill, path: drill.path.slice(0, i) })}
      summary={shown ? <><Amount count={shown.count} unit="villages" />, <Amount count={shown.count} unit="sites" /></> : error ? '' : 'Loading…'}
      footer={(
        <DrawerButtons onExport={onExport && (() => onExport(params))} exporting={exporting} back={listing}
          main={listing ? 'Back to details' : 'Open village list'} onMain={() => setListing(!listing)} />
      )}>
      {error && <p role="alert">Could not load the details. <button type="button" className="ik-second-button" onClick={reload}>Try again</button></p>}
      {listing ? <VillageList params={params} stream={drill.stream} /> : shown && <Breakdown data={shown} unit={unit} stream={drill.stream} onInto={into} />}
    </DetailsDrawer>
  )
}

function Amount({ count, unit }) {
  const [n, word] = amount(count, unit).split(' ')
  return <><b>{n}</b> {word}</>
}

/** Only ways to cut the figure that have more than one part. */
function Breakdown({ data, unit, stream, onInto }) {
  const sections = data.sections
    .map((section) => ({ ...section, rows: section.rows.filter((row) => row[unit] > 0) }))
    .filter((section) => section.rows.length > 1)
  if (!sections.length) return <p className="ik-quiet">Nothing more to break down.</p>
  return sections.map((section) => (
    <BreakdownSection key={section.key} title={section.title} format={fmtCount}
      rows={section.rows.map((row) => ({ key: row.key, name: rowName(section.key, row, stream), n: row[unit] }))}
      onOpen={(key) => onInto(section, section.rows.find((row) => row.key === key))} />
  ))
}
