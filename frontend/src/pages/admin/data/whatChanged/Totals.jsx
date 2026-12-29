import WordSwitch from '../../../../components/insights-kit/WordSwitch'
import OtherChanges from './OtherChanges'
import TypeTable from './TypeTable'
import { ENTITIES } from './model'

/** What one CPM file changed in total, for sites or for villages. `chosen`: the number whose list is open. */
export default function Totals({ file, entity, chosen, onEntity, onPick }) {
  const pick = onPick && ((more) => onPick({ entity, ...more }))
  const other = file.other.filter((o) => o.entity === entity)
  return (
    <>
      <WordSwitch small label="Count" options={ENTITIES} value={entity} onChange={onEntity} />
      <TypeTable rows={file[ENTITIES.find((e) => e.value === entity).rows]} first={!file.previous} chosen={chosen} onPick={pick} />
      {other.length > 0 && <OtherChanges rows={other} chosen={chosen} onPick={pick} />}
    </>
  )
}
