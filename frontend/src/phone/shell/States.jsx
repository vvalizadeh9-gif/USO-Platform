import { troubleOf } from '../../api/heldAnswers'
import Symbol, { Tile } from '../kit/Symbol'

const times = (n, draw) => Array.from({ length: n }, (_, i) => draw(i))
const Bone = ({ kind = '' }) => <i className={`pn-bone ${kind}`} />
const Card = ({ lines, kind = '' }) => <div className={`pn-card ${kind}`}><Bone kind="is-title" />{times(lines, (i) => <Bone key={i} />)}</div>
const Rows = () => (
  <div className="pn-list">
    {times(8, (i) => <div key={i} className="pn-row"><Bone kind="is-dot" /><span><Bone kind="is-title" /><Bone /></span></div>)}
  </div>
)
const SHAPES = {
  home: () => <><Card lines={1} />{times(3, (i) => <Card key={i} lines={2} kind="pn-grow" />)}</>,
  report: () => <><Bone kind="is-tools" /><Card lines={7} kind="pn-grow is-tall" /></>,
  rows: Rows,
  site: () => <><Card lines={3} /><Card lines={4} /></>,
}

/** The shape of the page while its figures are on their way. */
export function Bones({ shape = 'report' }) {
  const Shape = SHAPES[shape]
  return (
    <div className="pn-fit pn-bones" role="status" aria-label="Loading">
      <Shape />
      <p className="pn-still" aria-hidden="true">Slow connection, still loading</p>
    </div>
  )
}

const TROUBLE = {
  offline: { line: 'offline', tone: 'soft', title: 'No connection', note: 'This page is not on your phone yet. Pages you have opened stay here without a connection.' },
  silent: { line: 'warning', tone: 'rejected', title: 'UEP does not answer', note: 'Your phone is connected, but no answer came from UEP. Try again in a minute.' },
}
/** An answer UEP explains keeps its own words. */
const explained = (error) => ({
  line: 'warning', tone: 'rejected', title: 'This page did not open',
  note: typeof error?.response?.data?.detail === 'string' ? error.response.data.detail : 'UEP refused this page. Go back and try again.',
})

export function Trouble({ error, onRetry }) {
  const { line, tone, title, note } = TROUBLE[troubleOf(error)] ?? explained(error)
  return (
    <div className="pn-fit">
      <section className="pn-card pn-grow pn-trouble" role="alert">
        <Tile line={line} tone={tone} />
        <h2>{title}</h2>
        <p>{note}</p>
        <button type="button" className="pn-main" onClick={onRetry}><Symbol name="renew" size={22} />Try again</button>
      </section>
    </div>
  )
}

/** The page when it has figures; until then its bones, or what went wrong.
 * @param {{ read: { data: any, error?: any, reload: () => void }, shape?: keyof typeof SHAPES, children: (data: any) => React.ReactNode }} props */
export function Loaded({ read, shape, children }) {
  if (read.data != null) return children(read.data)
  return read.error ? <Trouble error={read.error} onRetry={read.reload} /> : <Bones shape={shape} />
}

export const Empty = ({ title, children }) => <p className="pn-empty"><b>{title}</b>{children}</p>
