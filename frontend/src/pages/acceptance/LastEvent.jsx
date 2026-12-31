import Glyph from '../../components/insights-kit/Glyph'
import { REJECTED } from './villageModel'
import { shortDay } from './words'

const by = (word, { by: who, at }) => [`${word}${who ? ` by ${who}` : ''}`, shortDay(at)].filter(Boolean).join(', ')

/** The last thing that happened to the village, in one line and its words. */
function lastEventOf(row) {
  const { returned, recovery, rejected, last_comment: comment } = row
  if (returned) return { tone: 'soft', icon: 'undo', title: by('Returned', returned), text: returned.reason }
  if (recovery?.status === 'waiting') return { tone: 'soft', icon: 'tick', title: by('Recovered', recovery), text: recovery.comment }
  if (row.state === REJECTED && recovery) {
    return { tone: 'bad', icon: 'undo', title: by('Sent back', recovery), text: `${recovery.comment}. ${row.category}, owner ${row.basket_owner}` }
  }
  if (row.state === REJECTED) {
    const title = ['Rejected', row.category, shortDay(rejected?.at)].filter(Boolean).join(', ')
    return { tone: 'bad', icon: 'close', title, text: [`Owner: ${row.basket_owner}`, rejected?.comment].filter(Boolean).join('. ') }
  }
  if (comment?.text) {
    const when = comment.age_days ? `${comment.age_days} d ago` : 'today'
    return { tone: 'plain', icon: 'comment', title: [comment.by, when].filter(Boolean).join(', '), text: comment.text }
  }
  return { tone: 'plain', icon: 'history', title: 'No comment yet', text: '' }
}

/** The last event with the way to the full story. `short` leaves its words out. */
export default function LastEvent({ row, short, onHistory, historyRef }) {
  const { tone, icon, title, text } = lastEventOf(row)
  // Nothing happened yet: only the way to the journey.
  if (icon === 'history') return <button type="button" ref={historyRef} className="wk-link av-journey-link" onClick={onHistory}>Approval journey</button>
  return (
    <div className={`av-event is-${tone}`}>
      <Glyph name={icon} />
      <div><b>{title}</b>{text && !short && <p dir="auto">{text}</p>}</div>
      <button type="button" ref={historyRef} className="wk-link" onClick={onHistory}>Approval journey</button>
    </div>
  )
}
