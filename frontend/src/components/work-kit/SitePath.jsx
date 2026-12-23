import Glyph from '../insights-kit/Glyph'
import { PATH_STEPS, pathPlace } from './siteStory'
import '../../styles/site-story.css'

const iconOf = (icon, i, { at, state }) => {
  if (i < at || state === 'all') return 'tick'
  return i === at && state === 'bad' ? 'close' : icon
}
const toneOf = (i, { at, state }) => {
  if (i < at || state === 'all') return 'is-past'
  if (i > at) return undefined
  return state === 'bad' ? 'is-now is-bad' : 'is-now'
}

/** On air, health check, drive test, submitted: where the site stands, in one
 * look (UEP-83). @param {{ step: string }} props */
export default function SitePath({ step }) {
  const place = pathPlace(step)
  return (
    <div className="ss-path" role="img" aria-label={`Step ${place.at + 1} of ${PATH_STEPS.length}: ${PATH_STEPS[place.at][0]}`} style={{ '--at': place.at }}>
      <u><i /></u>
      {PATH_STEPS.map(([name, icon], i) => (
        <span key={name} className={toneOf(i, place)}><b><Glyph name={iconOf(icon, i, place)} size={16} /></b>{name}</span>
      ))}
    </div>
  )
}
