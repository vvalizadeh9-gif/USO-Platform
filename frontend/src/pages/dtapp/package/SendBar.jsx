import { useState } from 'react'
import DateField from '../../../components/work-kit/DateField'
import { TextArea } from '../../../components/work-kit/Field'
import Glyph from '../../../components/insights-kit/Glyph'

/** The last step, always at the bottom of the page: the date, and Send. It turns yellow once every village passed. */
export default function SendBar({ form, dateError, needsComment, today, isReady, isSending, onChange, onSend }) {
  const [tried, setTried] = useState(false)
  const noComment = needsComment && !form.comment.trim()
  const wrongDate = form.date ? dateError : tried && isReady && 'Choose a date'
  const send = () => (dateError || noComment ? setTried(true) : onSend())
  return (
    <div className={`sp-bar${isReady ? ' is-ready' : ''}${isReady && dateError ? ' is-asking' : ''}`}>
      <span className="sp-tile"><Glyph name="calendar" size={22} /></span>
      <DateField label="Drive test date" text={form.date} today={today} error={wrongDate || ''} onChange={(date) => onChange({ date })} />
      {needsComment && <TextArea className="sp-comment" label="What did you change?" rows={1} maxLength={1000} value={form.comment} error={tried && isReady && noComment ? 'Write a comment' : ''} onChange={(comment) => onChange({ comment })} />}
      <button type="button" className="ik-main-button" disabled={!isReady || isSending} aria-busy={isSending || undefined} onClick={send}>Send for approval<Glyph name="send" size={18} /></button>
    </div>
  )
}
