import Glyph from '../../components/insights-kit/Glyph'
import { toLatinDigits } from '../../lib/persianDigits'
import LetterRef from '../../components/LetterRef'
import ProvinceCell from '../../components/ProvinceCell'
import { provinceName } from '../../lib/provinceNames'
import { nameOf } from './words'

/** A Persian name inside an English line. */
export const Fa = ({ children }) => <bdi lang="fa" dir="rtl">{children}</bdi>
/** A letter's number in English digits, in the order it was typed. */
export const LetterNo = ({ no }) => <LetterRef value={toLatinDigits(no ?? '')} />

/** The village and its ID; the button that opens the row. */
export function NameCell({ row, chosen, onOpen }) {
  return (
    <button type="button" className="wk-two" aria-current={chosen ? 'true' : undefined} onClick={onOpen}>
      <b>{row.village_name ? <Fa>{row.village_name}</Fa> : row.village_code}</b>
      <small>{row.village_code}</small>
    </button>
  )
}

/** Two short lines: the main word and a quiet one under it. */
export const TwoLines = ({ children, small }) => <span className="wk-two"><span>{children}</span><small>{small}</small></span>
export const SiteCell = ({ row }) => <TwoLines small={<ProvinceCell name={row.province} />}>{row.site_code}</TwoLines>

const RESULTS = { approved: 'tick', rejected: 'close' }
/** Every technology with its result. @param {{ techs: { tech: string, state: string }[] }} props */
export function TechCells({ techs }) {
  return (
    <span className="av-techs">
      {techs.map(({ tech, state }) => {
        const word = RESULTS[state] ? state : 'waiting'
        return (
          <span key={tech} className={`is-${word}`}>
            {RESULTS[state] ? <Glyph name={RESULTS[state]} size={14} /> : <i />}{tech}<span className="sr-only"> {word}</span>
          </span>
        )
      })}
    </span>
  )
}

export function StatusCell({ name, tone, note }) {
  return (
    <span className="wk-two">
      <span className="wk-state"><i className={`wk-key is-${tone}`} />{name}</span>
      {note && <small>{note}</small>}
    </span>
  )
}

/** The heading of a card about one village: its name, and where it is. */
export function VillageHead({ id, row, withContractor = true, headingRef, children }) {
  const place = [row.village_code, row.site_code, provinceName(row.province), withContractor && row.contractor].filter(Boolean)
  return (
    <header className="wk-head">
      <h2 id={id} ref={headingRef} tabIndex={-1} dir={row.village_name ? 'rtl' : undefined}>{row.village_name ? <Fa>{nameOf(row)}</Fa> : nameOf(row)}</h2>
      {children}
      <p>{place.join(', ')}</p>
    </header>
  )
}

/** One name and value of a card. */
export const Fact = ({ name, children }) => <div><dt>{name}</dt><dd>{children}</dd></div>
