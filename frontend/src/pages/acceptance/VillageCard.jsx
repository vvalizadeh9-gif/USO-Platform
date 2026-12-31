import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import WorkCard from '../../components/work-kit/WorkCard'
import { slideIn } from '../../components/work-kit/motion'
import { VillageHead } from './AcceptanceBits'
import VillageForm from './VillageForm'
import Journey from './Journey'
import LetterNote from './LetterNote'
import { MTN, actsOf } from './villageModel'
import { fmtCount } from '../../components/insights-kit/format'

/** The middle of the card slides 12px in the way the person moved: down to the
 * next village, sideways to the history. A save or a refresh moves nothing. */
function useCardSlide(cardRef, { villageId, at, story }) {
  const last = useRef({ villageId, at, story })
  useLayoutEffect(() => {
    const before = last.current
    last.current = { villageId, at, story }
    const body = cardRef.current?.querySelector('.wk-body')
    if (before.villageId !== villageId) slideIn(body, { y: at < before.at ? -12 : 12 })
    else if (before.story !== story) slideIn(body, { x: story ? 12 : -12 })
  }, [cardRef, villageId, at, story])
}

function PlaceButtons({ at, total, onStep }) {
  return (
    <>
      {at >= 0 && <span className="wk-place">{fmtCount(at + 1)} of {fmtCount(total)}</span>}
      <button type="button" className="ik-icon-button is-up" aria-label="Previous village" title="Previous village" disabled={at <= 0} onClick={() => onStep(-1)}>
        <Glyph name="chevron" />
      </button>
      <button type="button" className="ik-icon-button is-down" aria-label="Next village" title="Next village" disabled={at < 0 || at === total - 1} onClick={() => onStep(1)}>
        <Glyph name="chevron" />
      </button>
    </>
  )
}

/**
 * The chosen village: its form, or its approval journey.
 * @param {{ authority: string, row: object | null, at: number, total: number, viewer: string, book: object, edition: number,
 *   onStep: (way: number) => void, onDirty: Function, onSaved: Function, onFailed: Function, headingRef: React.RefObject<HTMLElement> }} props
 *   edition: counts the saves, so the form starts clean after each one.
 */
export default function VillageCard({ authority, row, at, total, viewer, book, edition, onStep, onClose, headingRef, ...form }) {
  const cardRef = useRef(null)
  const historyRef = useRef(null)
  const backRef = useRef(null)
  const [storyOf, setStoryOf] = useState(null)
  const acts = row ? actsOf(row, viewer) : []
  const story = Boolean(row) && (storyOf === row.village_id || !acts.length)
  useCardSlide(cardRef, { villageId: row?.village_id, at, story })
  const showStory = useCallback(() => {
    setStoryOf(row.village_id)
    requestAnimationFrame(() => backRef.current?.focus())
  }, [row])
  const hideStory = () => {
    setStoryOf(null)
    requestAnimationFrame(() => historyRef.current?.focus())
  }

  if (!row) return <WorkCard label="Village"><div className="wk-empty">No village chosen</div></WorkCard>
  return (
    <WorkCard cardRef={cardRef} labelledBy="av-village" head={(
      <VillageHead id="av-village" row={row} withContractor={viewer === MTN} headingRef={headingRef}>
        <PlaceButtons at={at} total={total} onStep={onStep} />
        {onClose && <button type="button" className="ik-icon-button" aria-label="Close the village" title="Close the village" onClick={onClose}><Glyph name="close" /></button>}
      </VillageHead>
    )}>
      <LetterNote row={row} authority={authority} />
      {story && (
        <div className="wk-body" tabIndex={0} role="region" aria-label="Approval journey">
          {acts.length > 0 && (
            <button type="button" ref={backRef} className="wk-link av-back" onClick={hideStory}><Glyph name="back" size={18} />Back to the form</button>
          )}
          <Journey key={`${row.village_id}:${edition}`} villageId={row.village_id} />
        </div>
      )}
      <div className="av-form" hidden={story}>
        {acts.length > 0 && (
          <VillageForm key={`${row.village_id}:${edition}`} authority={authority} row={row} viewer={viewer} acts={acts} book={book}
            onHistory={showStory} historyRef={historyRef} {...form} />
        )}
      </div>
    </WorkCard>
  )
}
