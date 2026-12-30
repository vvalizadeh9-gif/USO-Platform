import ProvinceCell from '../../../../components/ProvinceCell'
import { Either } from '../../kit/parts'
import { isOpen, stageName } from './stages'

export const Stage = ({ of }) => <span className={`wc-stage is-${of}`}><i aria-hidden="true" />{stageName(of)}</span>

/** What the file says about one site, a line for each: what, before and now. */
export const SiteLines = ({ lines }) => (
  <ul className="wc-lines">
    {lines.map((l) => <li key={l.what}><span>{l.what}</span><span>{l.from ?? <span className="sr-only">Not there before</span>}</span><span>{l.to ?? <span className="sr-only">Not there now</span>}</span></li>)}
  </ul>
)

const ANSWERS = { taken: 'Taken', refused: 'Kept ours' }

function Row({ site, answer, isLive, staysDone, onAnswer, onOpen }) {
  return (
    <tr onClick={onOpen}>
      <th scope="row"><button type="button" onClick={(e) => { e.stopPropagation(); onOpen() }}>{site.site_code}</button><small><ProvinceCell name={site.province} /></small></th>
      {!isLive && <td><Stage of={site.stage} /></td>}
      <td className="wc-what"><SiteLines lines={site.lines} /></td>
      <td className="wc-effect">{site.answer ? ANSWERS[site.answer] : staysDone ? 'Drive test stays done' : site.short}</td>
      {onAnswer && <td className="wc-answer" onClick={(e) => e.stopPropagation()}>{isOpen(site) && <Either label={site.site_code} value={answer} yes="Take" no="Keep ours" onChange={(take) => onAnswer(site.id, take)} />}</td>}
    </tr>
  )
}

/** The changed sites of one list. `answers`: site id -> true (take) or false. */
export default function SiteTable({ sites, isLive, answers, retests, onAnswer, onOpen }) {
  return (
    <table className="wc-table is-sites">
      <thead><tr>
        <th scope="col">Site</th>{!isLive && <th scope="col">Stage</th>}
        <th scope="col" className="wc-what"><span className="wc-lines-head"><span>Change</span><span>From</span><span>To</span></span></th>
        <th scope="col">{!isLive ? 'In UEP' : sites.every((s) => s.answer) ? 'Answer' : 'If you take it'}</th>{onAnswer && <th scope="col" className="wc-answer"><span className="sr-only">Your answer</span></th>}
      </tr></thead>
      <tbody>{sites.map((s) => <Row key={s.id} site={s} isLive={isLive} answer={answers[s.id] ?? null} staysDone={s.can_retest && !retests(s)} onAnswer={onAnswer} onOpen={() => onOpen(s.id)} />)}</tbody>
    </table>
  )
}
