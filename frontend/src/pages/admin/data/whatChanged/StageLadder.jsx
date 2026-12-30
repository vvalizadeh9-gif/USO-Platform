import { Rung, Rungs } from './Rungs'
import { GROUPS, groupOf, partName, partsOf } from './stages'

const NOTES = { early: 'Updated automatically' }
const comingNotes = (canAnswer) => ({ early: 'Will be updated automatically', live: canAnswer ? 'Will wait for your answer' : 'Will wait for the PM' })

/** The sites before on air by their stage, and the sites on air by their answer.
 * `coming`: the file is not in yet. Without `onPick` it is only read. */
export default function StageLadder({ sites, chosen, canAnswer, coming = false, onPick }) {
  const notes = coming ? comingNotes(canAnswer) : NOTES
  return Object.entries(GROUPS).map(([group, name]) => {
    const own = sites.filter((s) => groupOf(s) === group), isChosen = chosen?.group === group
    const pick = (part, count) => (onPick && count > 0 ? () => onPick({ group, part }) : undefined)
    return (
      <Rungs key={group} id={group} icon={group === 'early' ? 'renew' : 'mast'} name={name} note={notes[group]} total={<b>{own.length}</b>} isOn={isChosen && !chosen.part} onPick={pick(null, own.length)}>
        {!(coming && group === 'live') && <ol>{partsOf(own, group).map(({ key, count }) => <Rung key={key} tone={key} name={partName(key, canAnswer)} isOn={isChosen && chosen.part === key} onPick={pick(key, count)}><b>{count}</b></Rung>)}</ol>}
      </Rungs>
    )
  })
}
