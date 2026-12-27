import Glyph from '../../components/insights-kit/Glyph'
import PickField from '../../components/work-kit/PickField'
import { EmptyNote } from '../../components/work-kit/WorkCard'
import { Fa } from './AcceptanceBits'
import { ownerOptions } from './reasonModel'
import { ApprovedBefore, TechPick } from './TechPick'
import VillageNote from './VillageNote'
import { isRejected, pairOf, whyOf, whyProblems } from './letterModel'
import { APPROVED } from './villageModel'
import { nameOf } from './words'
import ProvinceCell from '../../components/ProvinceCell'

const TECHS = ['2G', '3G', '4G']

/** The second line of a rejected village: why, and who owns it. */
function WhyLine({ row, why, wrong, book, onWhy }) {
  const reasons = book.reasons.map(({ code, label, owner }) => ({ value: code, label, hint: owner ?? '' }))
  return (
    <tr className="av-why-line">
      <td colSpan={TECHS.length + 4}>
        <div className="wk-line wk-enter">
          <PickField bare small label={`Why ${row.village_code} is rejected`} placeholder="Why rejected" options={reasons} value={why.category} error={wrong.category && 'Pick a reason'}
            onChange={(category) => onWhy({ category, owner: book.ownerFor(category) })} />
          {why.category && (book.mayChooseOwner(why.category)
            ? <PickField bare small label={`Owner of ${row.village_code}`} placeholder="Pick an owner" options={ownerOptions(book)} value={why.owner} error={wrong.owner && 'Pick an owner'} onChange={(owner) => onWhy({ owner })} />
            : <span className="av-fixed-owner">{book.ownerName(why.owner)}</span>)}
        </div>
      </td>
    </tr>
  )
}

function TechCell({ row, tech, picks, onPick }) {
  const asked = row.techs.find((t) => t.tech === tech)
  if (!asked) return null
  if (asked.state === APPROVED) return <ApprovedBefore><span className="sr-only">Approved before</span></ApprovedBefore>
  return <TechPick tech={tech} label={`${row.village_code} ${tech}`} value={picks[tech]} onPick={onPick} />
}

function VillageRows({ letter, row, tried, book, onPick, onWhy, onRemove }) {
  const id = row.village_id
  const rejected = isRejected(letter, row)
  const why = whyOf(letter, id)
  return (
    <>
      <tr className={rejected ? 'has-why' : undefined}>
        <td>
          <span className="wk-two"><b>{row.village_name ? <Fa>{row.village_name}</Fa> : row.village_code}</b><small>{pairOf(row)}</small></span>
        </td>
        {TECHS.map((tech) => <td key={tech} className="av-c-pick"><TechCell row={row} tech={tech} picks={letter.picks[id]} onPick={(result) => onPick(id, tech, result)} /></td>)}
        <td className="av-c-province"><ProvinceCell name={row.province} /></td>
        <td className="av-c-note">
          <VillageNote name={nameOf(row)} code={row.village_code} must={rejected} wrong={tried && rejected} value={why.comment} onChange={(comment) => onWhy(id, { comment })} />
        </td>
        <td className="av-c-out">
          <button type="button" className="ik-icon-button" aria-label={`Remove ${row.village_code}`} title="Remove" onClick={() => onRemove(id)}><Glyph name="close" size={18} /></button>
        </td>
      </tr>
      {rejected && <WhyLine row={row} why={why} wrong={tried ? whyProblems(why) : {}} book={book} onWhy={(patch) => onWhy(id, patch)} />}
    </>
  )
}

/** The villages of the letter with the result of every technology. */
export default function LetterVillages({ letter, ...rest }) {
  if (!letter.rows.length) {
    return (
      <EmptyNote icon={<Glyph name="site" size={28} />} title="No villages yet">
        <span>Paste site ID-village ID. All start as approved, and you mark only the rejected ones.</span>
      </EmptyNote>
    )
  }
  return (
    <div className="wk-rows av-letter-rows">
      <table aria-label="Villages in the letter">
        <thead>
          <tr>
            <th scope="col">Village</th>
            {TECHS.map((tech) => <th key={tech} scope="col" className="av-c-pick">{tech}</th>)}
            <th scope="col" className="av-c-province">Province</th>
            <th scope="col" className="av-c-note"><span className="sr-only">Comment</span></th>
            <th scope="col" className="av-c-out"><span className="sr-only">Remove</span></th>
          </tr>
        </thead>
        <tbody>{letter.rows.map((row) => <VillageRows key={row.village_id} letter={letter} row={row} {...rest} />)}</tbody>
      </table>
    </div>
  )
}
