import { formatGregorian } from '../../lib/dates'
import { plural, stageOf } from '../../pages/explorer/explorerModel'
import { blocksOf, describe, ofVillage } from '../../pages/explorer/historyModel'
import { story } from '../../pages/explorer/journeyModel'
import Symbol from '../kit/Symbol'
import { Loaded } from '../shell/States'
import { useRead } from '../shell/useRead'

function Line({ event, letter, inVillage, onLetter }) {
  const { icon, tone, text, by } = describe(event), { villages } = event
  const where = inVillage || !villages.length ? null : villages.length === 1 ? villages[0].code : plural(villages.length, 'village')
  return (
    <li className={tone ? `is-${tone}` : undefined}>
      <i><Symbol name={icon} size={16} /></i>
      <b>{text}</b>
      <small dir="auto">{[formatGregorian(event.at) ?? 'No date', by, where].filter(Boolean).join(', ')}</small>
      {letter
        ? <button type="button" onClick={() => onLetter(letter.id)}><Symbol name="letter" size={18} /><bdi>{letter.number}</bdi></button>
        : event.letter && <small><bdi>{event.letter.number}</bdi></small>}
    </li>
  )
}

/** Who did what, from the beginning to today; one village's when it is asked for. */
export default function HistoryPart({ record, village, onLetter }) {
  const read = useRead(`/explorer/sites/${record.id}/history`)
  const isOpen = stageOf(record.status) !== 'done'
  return (
    <Loaded read={read} shape="site">
      {(events) => (
        <section className="pn-card">
          {village && <h2>Village {village}</h2>}
          {blocksOf(ofVillage(events, village)).map((block, i) => (
            <div key={i} className="pn-log">
              <h3>{block.name}</h3>
              <ol>
                {block.events.map((event, k) => (
                  <Line key={k} event={event} inVillage={Boolean(village)} letter={record.letters.find(({ id }) => id === event.letter?.id)} onLetter={onLetter} />
                ))}
              </ol>
            </div>
          ))}
          {isOpen && !village && <p className={`pn-notice${record.status.late_days > 0 ? ' is-bad' : ''}`}><b>Now:</b> {story(record)}</p>}
        </section>
      )}
    </Loaded>
  )
}
