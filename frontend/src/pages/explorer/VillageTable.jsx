import { useEffect, useMemo, useRef } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import { Fa } from '../../components/work/parts'
import { formatGregorian } from '../../lib/dates'
import { orderVillages, sideName } from './explorerModel'
import LetterButton from './LetterButton'

const MARK = { approved: 'tick', rejected: 'close' }
const OFFICE = { ict: 'Telecom ministry', cra: 'Communications Regulatory Authority' }
const LAST_IN_TURN = 14

/** One answer: the word, the reason of a rejection, and its letter. What
 * still waits stays quiet. */
function Answer({ side, letter, onLetter }) {
  const date = formatGregorian(side.decided_date ?? side.filed_date)
  return (
    <span className={`xp-answer is-${side.status}`}>
      {MARK[side.status] && <i><Glyph name={MARK[side.status]} size={14} /></i>}
      <span>
        <b>{sideName(side)}</b>
        {side.status === 'rejected' && side.case?.category ? <small title={side.case.category}>{side.case.category}</small> : side.status !== 'pending' && date && <small>{date}</small>}
      </span>
      {letter && <LetterButton letter={letter} onOpen={onLetter} />}
    </span>
  )
}

/** The target villages in a card of their own, with the answer of ICT and of CRA,
 * rejected first. A village's name opens its history. */
export default function VillageTable({ villages, letters, lit, onLetter, onHistory }) {
  const rows = useMemo(() => orderVillages(villages), [villages])
  const byId = useMemo(() => new Map(letters.map((l) => [l.id, l])), [letters])
  const litRef = useRef(null)
  useEffect(() => { litRef.current?.scrollIntoView?.({ block: 'nearest' }) }, [lit])
  return (
    <section className="ik-card xp-villages" aria-labelledby="xp-villages">
      <header><h2 id="xp-villages">Answers by village</h2></header>
      <div className="xp-table" tabIndex={0} role="group" aria-label="Villages, scrolls">
        <table aria-label="Answers by village">
          <thead><tr><th scope="col">Village</th>{['ict', 'cra'].map((key) => <th key={key} scope="col"><span className="xp-office" title={OFFICE[key]}><Glyph name={key} size={24} />{key.toUpperCase()}</span></th>)}</tr></thead>
          <tbody>
            {rows.map((v, i) => {
              const isLit = Boolean(lit) && v.code === lit
              return (
                <tr key={v.id} ref={isLit ? litRef : undefined} className={isLit ? 'is-on' : undefined} data-village={v.code} style={{ '--at': Math.min(i, LAST_IN_TURN) }}>
                  <th scope="row">
                    <button type="button" className="xp-who" title={`History of ${v.code}`} onClick={() => onHistory(v.code)}>
                      <Fa>{v.name}</Fa><small>{v.code || '—'}</small><Glyph name="history" size={14} />
                    </button>
                  </th>
                  {[v.ict, v.cra].map((side, k) => (
                    <td key={k}><Answer side={side} letter={byId.get(side.letter_id)} onLetter={onLetter} /></td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
