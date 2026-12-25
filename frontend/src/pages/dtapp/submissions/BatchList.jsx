import { shamsiDay } from '../../../lib/shamsi'
import { useTip } from '../../../components/insights-kit/tip'
import SplitBar from '../../../components/work-kit/SplitBar'
import WorkCard from '../../../components/work-kit/WorkCard'
import { Chip } from '../cells'
import { useRadioKeys } from '../useRadioKeys'
import { plural } from '../words'
import { mojriParts } from './format'
import ListHead from '../ListHead'

function BatchRow({ batch, chosen, tabStop, onOpen }) {
  const tip = useTip()
  const isDraft = batch.status === 'draft'
  const parts = mojriParts(batch.mojri)
  return (
    <button type="button" role="option" aria-selected={chosen} tabIndex={tabStop ? 0 : -1} onClick={() => onOpen(batch.number)}>
      <span className="dta-line"><b>#{batch.number}</b>{isDraft ? <Chip>Draft</Chip> : <span className="dta-quiet">{shamsiDay(batch.mtn_letter_date)}</span>}</span>
      <span className="dta-line is-under">
        {isDraft ? <span className="dta-bar-tip" /> : (
          <span className="dta-bar-tip" {...tip({ rows: parts.map((part) => ({ label: `${part.count} ${part.words}` })) })}><SplitBar parts={parts} /></span>
        )}
        <span>{plural(batch.villages, 'village')}</span>
      </span>
    </button>
  )
}

/** Every batch, the newest first, with how much of it Mojri shows. */
export default function BatchList({ batches, chosen, onOpen, onImport }) {
  const isListed = batches.some((batch) => batch.number === chosen)
  const onKeyDown = useRadioKeys('option')
  return (
    <WorkCard label="Batches" head={<ListHead />}>
      <div className="dta-batches" role="listbox" aria-label="Batches" onKeyDown={onKeyDown}>
        {batches.map((batch, i) => <BatchRow key={batch.number} batch={batch} chosen={batch.number === chosen} tabStop={isListed ? batch.number === chosen : i === 0} onOpen={onOpen} />)}
      </div>
      {onImport && <button type="button" className="wk-link dta-past-in" onClick={onImport}>Import past batches</button>}
    </WorkCard>
  )
}
