import { LetterDots } from '../../../components/letter-path/LetterPath'
import { letterDay } from '../../../components/letter-path/letterPath'
import WorkCard from '../../../components/work-kit/WorkCard'
import { Chip, Marks } from '../cells'
import ListHead from '../ListHead'
import { useRadioKeys } from '../useRadioKeys'
import { plural } from '../words'
import { mojriParts } from './format'

function BatchRow({ batch, chosen, tabStop, onOpen }) {
  const isDraft = batch.status === 'draft'
  return (
    <button type="button" role="option" aria-selected={chosen} tabIndex={tabStop ? 0 : -1} onClick={() => onOpen(batch.number)}>
      <span className="dta-line"><b>Batch {batch.number}</b>{isDraft ? <Chip tone="soon">Not sent yet</Chip> : <span className="dta-quiet">{letterDay(batch.letters, 'mtn')}</span>}</span>
      <span className="dta-line">
        {!isDraft && <Marks parts={mojriParts(batch.mojri)} />}
        <span className="dta-quiet">{plural(batch.villages, 'village')}</span>
        {!isDraft && <LetterDots letters={batch.letters} />}
      </span>
    </button>
  )
}

/** Every batch, the newest first, with how much of it Mojri shows; then the
 * late villages that went before UEP, when there are some. */
export default function BatchList({ batches, chosen, onOpen, outside, isOutside, onOutside, onImport }) {
  const isListed = batches.some((batch) => batch.number === chosen)
  const onKeyDown = useRadioKeys('option')
  return (
    <WorkCard label="Batches" head={<ListHead />} foot={onImport && <button type="button" className="wk-link" onClick={onImport}>Import past batches</button>}>
      <div className="dta-batches" role="listbox" aria-label="Batches" onKeyDown={onKeyDown}>
        {batches.map((batch, i) => <BatchRow key={batch.number} batch={batch} chosen={batch.number === chosen} tabStop={isListed ? batch.number === chosen : i === 0} onOpen={onOpen} />)}
        {outside > 0 && (
          <button type="button" role="option" aria-selected={isOutside} tabIndex={isOutside || !batches.length ? 0 : -1} onClick={onOutside}>
            <span className="dta-line"><b>Sent outside UEP</b></span>
            <span className="dta-line"><span className="dta-bad">{plural(outside, 'village')} not in Mojri</span></span>
          </button>
        )}
      </div>
    </WorkCard>
  )
}
