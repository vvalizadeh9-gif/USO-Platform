import { useMemo } from 'react'
import { formatGregorian } from '../../lib/dates'
import { orderVillages, sideName } from '../../pages/explorer/explorerModel'
import { Empty } from '../shell/States'
import Symbol from '../kit/Symbol'

const MARK = { approved: 'tick', pending: 'clock', rejected: 'close' }

/** One authority's answer: the word, its date, why it was refused, its letter. */
function Answer({ name, side, letter, onLetter }) {
  const facts = [formatGregorian(side.decided_date ?? side.filed_date), side.status === 'rejected' && side.case?.category].filter(Boolean)
  return (
    <div className={`pn-answer is-${side.status}`}>
      <i><Symbol name={MARK[side.status]} size={14} /></i>
      <span><b>{name}: {sideName(side)}</b>{facts.length > 0 && <small dir="auto">{facts.join(', ')}</small>}</span>
      {letter && <button type="button" onClick={() => onLetter(letter.id)}><Symbol name="letter" size={18} /><bdi>{letter.number}</bdi></button>}
    </div>
  )
}

/** Every village with its two answers, the refused ones first. */
export default function VillagesPart({ record, village: lit, onLetter, onHistory }) {
  const villages = useMemo(() => orderVillages(record.villages), [record.villages])
  const letters = useMemo(() => new Map(record.letters.map((letter) => [letter.id, letter])), [record.letters])
  if (!villages.length) return <Empty title="No target villages">This site has none.</Empty>
  return villages.map((village) => (
    <section key={village.id} className={`pn-card pn-village${village.code === lit ? ' is-on' : ''}`}>
      <button type="button" onClick={() => onHistory(village.code)} aria-label={`${village.name}, ${village.code ?? 'no ID'}, open its history`}>
        <b lang="fa" dir="auto">{village.name}</b><small>{village.code || '—'}</small><Symbol name="history" size={18} />
      </button>
      {record.acceptance_started
        ? ['ict', 'cra'].map((key) => <Answer key={key} name={key.toUpperCase()} side={village[key]} letter={letters.get(village[key].letter_id)} onLetter={onLetter} />)
        : <small>ICT and CRA answer after the drive test.</small>}
    </section>
  ))
}
