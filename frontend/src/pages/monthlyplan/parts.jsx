import { InsightsFailed } from '../../components/insights-kit/PageStates'
import { fmtSigned } from '../../components/insights-kit/format'
import GrowBar from '../../components/work-kit/GrowBar'
import WorkBones from '../../components/work-kit/WorkBones'
import { EmptyNote } from '../../components/work-kit/WorkCard'

const part = (n, all) => Math.min(100, (n / Math.max(1, all)) * 100)

/** A PIP inside the work its owner holds; the mark is the usual month. Drag it to change the PIP. */
export function Load({ n, holds, usual, onDrag, onDrop }) {
  return (
    <span className={`pb-load${n > holds ? ' is-over' : ''}${onDrag ? ' is-open' : ''}`} title={`Holds ${holds}, usually ${usual} a month`}>
      <u aria-hidden="true"><GrowBar value={part(n, holds)} /><em style={{ left: `${part(usual, holds)}%` }} />{onDrag && <s style={{ left: `${part(n, holds)}%` }} />}</u>
      {onDrag && <input type="range" min="0" max={holds} value={Math.min(n, holds)} tabIndex={-1} aria-hidden="true" onChange={(e) => onDrag(e.target.value)} onPointerUp={onDrop} />}
    </span>
  )
}

/** Done out of the PIP; the mark is where an even pace is today. @param {{ x: object, at: number }} props x: from paceOf. */
export function Pace({ x, at }) {
  if (x.pip == null) return <span className="pb-pace"><span className="pb-n"><b>{x.done}</b></span><span className="pb-n">No PIP</span></span>
  return (
    <span className={`pb-pace${x.late ? ' is-late' : ''}`}>
      <span className="pb-n"><b>{x.done}</b> of {x.pip}</span>
      <span className="pb-load"><u aria-hidden="true"><GrowBar value={part(x.done, x.pip)} /><em style={{ left: `${at}%` }} /></u></span>
      <span className="pb-end">{fmtSigned(x.end - x.pip)}</span>
    </span>
  )
}

/** What stands in the page's place until its months are here. */
export function BoardState({ error, onRetry }) {
  if (error === 'denied') return <div className="ik-card"><EmptyNote title="The PIPs are not open to your account">Ask an administrator if you need them.</EmptyNote></div>
  return error ? <InsightsFailed what="The PIPs" onRetry={onRetry} /> : <WorkBones />
}
