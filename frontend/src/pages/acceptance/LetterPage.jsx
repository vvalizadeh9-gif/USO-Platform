import { useCallback, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import InsightsPage from '../../components/insights-kit/InsightsPage'
import DrawnTick from '../../components/work-kit/DrawnTick'
import { TextArea } from '../../components/work-kit/Field'
import WorkCard from '../../components/work-kit/WorkCard'
import { useLeaveGuard } from '../../components/work-kit/useLeaveGuard'
import { useSay } from '../../components/work-kit/useSay'
import { detailMessage } from '../../lib/apiError'
import { useHomeData } from '../../shell/HomeData'
import { LetterNo } from './AcceptanceBits'
import CodeBox from './CodeBox'
import LetterFields from './LetterFields'
import LetterVillages from './LetterVillages'
import { problemLine } from './formModel'
import { isRejected, isStarted } from './letterModel'
import { useReasonBook, useVillages } from './useAcceptanceData'
import { useFileDrop } from './useFileDrop'
import { useFirstWrong } from './useVillageForm'
import { useLetter } from './useLetter'
import { CONTRACTOR, viewerOf } from './villageModel'
import { villages } from './words'
import '../../styles/acceptance.css'

function SentCard({ sent, isContractor, title, onBack, onAnother }) {
  const focus = useCallback((el) => el?.focus(), [])
  return (
    <section className="ik-card av-sent" role="status">
      <span className="av-done"><DrawnTick size={32} /></span>
      <h2 ref={focus} tabIndex={-1}>Letter <LetterNo no={sent.no} /> is submitted</h2>
      <p>{villages(sent.count)} {isContractor ? 'sent to MTN for the check' : 'updated'}</p>
      <div>
        <button type="button" className="ik-second-button" onClick={onBack}>Back to {title}</button>
        <button type="button" className="ik-main-button" onClick={onAnother}>Fill another letter</button>
      </div>
    </section>
  )
}

/** Grey until there is a letter number, its date and a village. */
function LetterFoot({ letter, wrong, busy, onSave }) {
  const count = letter.rows.length
  const isReady = Boolean(count && letter.no.trim() && letter.date)
  const rejected = letter.rows.filter((row) => isRejected(letter, row)).length
  return (
    <>
      <p role="status" className={wrong ? 'is-bad' : undefined}>
        {wrong || (!isReady && 'Needs the letter number, its date and its villages') || (count > 0 && <><span className="is-good">{count - rejected} approved</span>, <span className={rejected ? 'is-bad' : undefined}>{rejected} rejected</span></>)}
      </p>
      <button type="button" className="ik-main-button" title="Ctrl Enter" disabled={busy || !isReady} onClick={onSave}>
        {busy ? 'Submitting' : `Submit ${count ? villages(count) : ''}`.trim()}
      </button>
    </>
  )
}

/** Fill by letter (UEP-82): the letter at the left, its villages at the right. */
export default function LetterPage({ authority }) {
  const navigate = useNavigate()
  const home = useHomeData()
  const book = useReasonBook(authority)
  const { data } = useVillages(authority)
  const { say, message } = useSay()
  const edit = useLetter(authority)
  const { letter, shown, problems } = edit
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(null)
  const [tries, setTries] = useState(0)
  const workRef = useRef(null)
  const codesRef = useRef(null)
  useFirstWrong(workRef, tries)
  const drop = useFileDrop(edit.addFiles)
  const guard = useLeaveGuard(() => !sent && isStarted(letter), { title: 'Leave this letter?' })
  const title = `${authority} results`
  const back = `/filing/${authority.toLowerCase()}`

  const addText = async (text) => {
    try {
      const found = await edit.addText(text)
      if (/[\n\r]/.test(text.trim())) say.good(`${villages(found)} added`)
    } catch (err) {
      say.bad(detailMessage(err, 'The villages could not be looked up. Try again.'))
    }
    codesRef.current?.focus()
  }
  const save = async () => {
    if (busy || sent) return
    edit.tryNow()
    if (Object.keys(problems).length) { setTries((n) => n + 1); return }
    setBusy(true)
    try {
      await edit.send()
      setSent({ no: letter.no.trim(), count: letter.rows.length })
      home?.reload?.()
    } catch (err) {
      edit.refuse(err)
      setTries((n) => n + 1)
      say.bad(detailMessage(err, 'Nothing was saved. Check your connection, then try again.'))
    } finally {
      setBusy(false)
    }
  }
  const onKeyDown = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.key !== 'Enter') return
    e.preventDefault()
    save()
  }
  const another = () => { setSent(null); edit.restart() }
  const anyRejected = letter.rows.some((row) => isRejected(letter, row))

  return (
    <InsightsPage title="Fill by letter" className="av-page" switcher={<span className="av-own">{authority}</span>} back={{ to: back, label: `Back to ${title}` }}>
      {sent ? (
        <SentCard sent={sent} isContractor={viewerOf(data?.can) === CONTRACTOR} title={title} onBack={() => navigate(back)} onAnother={another} />
      ) : (
        <div ref={workRef} className="wk-work is-wide-list" onKeyDown={onKeyDown}>
          <WorkCard label="Letter">
            <form className={`wk-body av-letter-form${drop.isOver ? ' is-over' : ''}`} noValidate {...drop.bind} onSubmit={(e) => { e.preventDefault(); save() }}>
              <LetterFields letter={letter} errors={shown} onChange={edit.put} files={edit.files} />
              <CodeBox letter={letter} villages={data?.rows ?? []} error={shown.rows} busy={edit.finding} inputRef={codesRef}
                onText={addText} onRows={edit.addRows} onDropRefused={edit.dropRefused} />
              <TextArea label="Comment on the whole letter" note="optional" rows={2} placeholder="Goes to every village in this letter" value={letter.comment} error={shown.comment} onChange={(comment) => edit.put({ comment })} />
            </form>
          </WorkCard>
          <WorkCard label="Villages in the letter" foot={<LetterFoot letter={letter} wrong={problemLine(shown, 'submit')} busy={busy} onSave={save} />}
            head={(
              <header className="av-list-head">
                <h2>{letter.rows.length ? villages(letter.rows.length) : 'Villages'}</h2>
                {anyRejected && <button type="button" className="wk-link" onClick={edit.approveAll}>All approved</button>}
              </header>
            )}>
            <LetterVillages letter={letter} tried={edit.tried} book={book} onPick={edit.pick} onWhy={edit.setWhy} onRemove={edit.remove} />
          </WorkCard>
        </div>
      )}
      {message}
      {guard.dialog}
    </InsightsPage>
  )
}
