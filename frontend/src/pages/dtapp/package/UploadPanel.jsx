import Glyph from '../../../components/insights-kit/Glyph'

const inMb = (bytes) => Math.round(bytes / 1048576)
const countOf = (villages) => (villages.length === 1 ? 'One ZIP, 1 village' : `One ZIP, ${villages.length} villages`)

/** One problem is named with its village; of several only the number is told, the red boxes show the rest. */
function problemView(problems, again, help) {
  const [first, ...others] = problems
  return {
    tone: 'bad', icon: 'warning', main: again, second: first.isFolder && help,
    title: others.length ? `${problems.length} problems` : first.text, line: !others.length && <bdi>{first.village}</bdi>,
  }
}

/** What the panel says and offers in each state, in a few words: `{ tone, icon, title, line, main, second }`. */
function viewOf({ villages, pack, passed, problems, onChoose, onContinue, onStop, onHelp }) {
  const again = { label: 'Upload a new ZIP', onClick: onChoose }
  const help = { label: 'How to fix', onClick: onHelp }
  const stop = { label: 'Stop', onClick: onStop }
  const done = { tone: 'good', icon: 'tick', title: villages.length === 1 ? 'The village passed' : `All ${villages.length} villages passed`, second: { ...again, label: 'Change ZIP' } }
  switch (pack?.state) {
    case undefined: return passed ? done : { tone: 'empty', icon: 'upload', title: 'Upload site ZIP or RAR', line: countOf(villages), main: { label: 'Choose ZIP', onClick: onChoose } }
    case 'sending': return { tone: 'moving', icon: 'upload', title: `${Math.floor(pack.at * 100)}%`, line: `${inMb(pack.at * pack.size)} of ${inMb(pack.size)} MB`, second: stop }
    case 'stopped': return { tone: 'moving', icon: 'warning', title: 'Connection lost', line: `Stopped at ${Math.floor(pack.at * 100)}%`, main: { label: 'Continue upload', onClick: onContinue }, second: again }
    case 'refused': return { tone: 'bad', icon: 'warning', title: pack.error, main: again, second: help }
    case 'checking': return { tone: 'moving is-checking', icon: 'upload', title: 'Checking', second: stop }
    default: return problems.length ? problemView(problems, again, help) : done
  }
}

/** One panel for the whole upload. It keeps its place and its size: only its words, icon and fill change. */
export default function UploadPanel({ isEditable, ...props }) {
  const { tone, icon, title, line, main, second } = viewOf(props)
  const { pack, passed, onChoose } = props
  const percent = Math.floor((pack?.at ?? 0) * 100)
  const isMoving = tone.startsWith('moving')
  return (
    // The buttons inside do the same for the keyboard; the panel is only a larger place to click.
    <section className={`sp-panel is-${tone}`} aria-label="Upload" style={{ '--at': pack?.at ?? 0 }} onClick={pack || passed || !isEditable ? undefined : onChoose}>
      <i className="sp-level" aria-hidden="true" />
      <span className="sp-tile" key={icon}><Glyph name={icon} size={26} /></span>
      <div role={tone === 'bad' ? 'alert' : undefined}>
        <b {...(isMoving && { role: 'progressbar', 'aria-label': 'Upload', 'aria-valuenow': percent, 'aria-valuemin': 0, 'aria-valuemax': 100 })}>{title}</b>
        {line && <span>{line}</span>}
      </div>
      {[[second, 'ik-second-button'], [main, 'ik-main-button']].map(([act, look]) => act && (
        <button key={look} type="button" className={look} disabled={!isEditable} onClick={(e) => { e.stopPropagation(); act.onClick() }}>{act.label}</button>
      ))}
    </section>
  )
}
