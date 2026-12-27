import { useRef, useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { Go } from '../kit/parts'
import BudgetReview from './BudgetReview'
import CpmReview from './CpmReview'
import MojriReview from './MojriReview'
import { Done, Waiting } from './Progress'
import WorkReview from './WorkReview'
import { isBusy } from './intake'
import '../../../styles/admin-upload.css'

const VIEWS = { cpm: CpmReview, work: WorkReview, budget: BudgetReview, mojri: MojriReview }

/** What the card says before there is a file. */
function Empty({ title, children, refused, onFile }) {
  const input = useRef(null)
  return (
    <div className="adm-slide adm-empty">
      <span className="adm-tile is-large up-drop"><Glyph name="upload" size={36} /></span>
      <h2>{title}</h2>
      <p>{children}</p>
      <input ref={input} type="file" accept=".xlsx,.xls" hidden aria-label="File" onChange={(e) => { onFile(e.target.files[0]); e.target.value = '' }} />
      <Go onClick={() => input.current.click()}>Choose a file</Go>
      {refused && <p className="adm-warn" role="alert"><Glyph name="warning" size={20} />{refused}</p>}
    </div>
  )
}

/** One place for every file: drop it, see what it brings, take it in. The state
 * is `intake` (useIntake), owned by the page. */
export default function DropCard({ intake, onSeeHistory, title = 'Drop any file here', children = 'CPM, Mojri, drive tests, ICT or CRA letters, budget files. UEP sees which one it is, and shows you what changes before anything does.' }) {
  const [over, setOver] = useState(false)
  const { phase, file, kind, preview } = intake
  const idle = phase === 'idle'
  const View = preview && VIEWS[kind]
  const drop = (e) => {
    if (!idle) return
    e.preventDefault()
    setOver(false)
    intake.take(e.dataTransfer.files[0])
  }
  return (
    <section className={`adm-card adm-drop up-drop-card${over ? ' is-over' : ''}${idle ? '' : ' is-full'} is-${phase}`} aria-label="Bring in a file"
      onDragOver={(e) => { if (!idle) return; e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}>
      {idle && <Empty title={title} refused={intake.refused} onFile={intake.take}>{children}</Empty>}
      {isBusy(phase) && <Waiting intake={intake} />}
      {/* Kept while saving, so a refused save finds the answers as they were. */}
      {(phase === 'review' || phase === 'save') && View && (
        <div className="up-review" hidden={phase === 'save'}>
          <View file={file} upload={intake.upload} preview={preview} onSaving={intake.saving} onCancel={intake.clear} onDone={intake.finish} onChanged={intake.changed} />
        </div>
      )}
      {phase === 'done' && <Done intake={intake} onSeeHistory={onSeeHistory} />}
    </section>
  )
}
