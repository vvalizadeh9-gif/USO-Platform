import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import api from '../../api/client'
import Glyph from '../../components/insights-kit/Glyph'
import UepMark from '../../components/UepMark'
import { useAuth } from '../../context/AuthContext'
import { FEATURE as F, can } from '../../lib/access'
import { useReads } from '../../lib/useReads'
import AdminPage, { PageWait } from './kit/AdminPage'
import { useAdmin } from './kit/adminContext'
import { Line, SaveBar, Switch } from './kit/parts'
import BandWaves from '../../components/band/BandWaves'
import { LIMITS, formFromServer, isDirty, lastSavedText, toPayload, validateForm } from './signInSettings'

const URL = '/admin/signin-settings'
const when = (value) => new Date(value).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** How the sign-in page looks with these words. */
function Live({ form }) {
  const window = [form.notice_from && `From ${when(form.notice_from)}`, form.notice_to && `until ${when(form.notice_to)}`].filter(Boolean).join(' ')
  return (
    <section className="adm-live" aria-label="How the sign-in page looks">
      <div className="adm-live-band"><BandWaves once /><span className="adm-live-mark"><UepMark size={44} brand /></span><strong>Good to see you.</strong><p>Every USO site, from on air to accepted.</p></div>
      <div className="adm-live-side">
        <AnimatePresence>
          {form.notice_enabled && (
            <motion.p layout className="adm-note" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }}>
              <Glyph name="info" size={20} /><span>{form.notice_text || 'Your message appears here'}{window && <small>{window}</small>}</span>
            </motion.p>
          )}
        </AnimatePresence>
        <motion.div layout className="adm-live-card" aria-hidden="true"><b>Sign in</b><span>Username</span><i /><span>Password</span><i /><em>Sign in</em></motion.div>
        <motion.div layout className="adm-live-help"><b>{form.support_name || 'Support'}</b><span>{[form.support_email, form.support_phone].filter(Boolean).join(' · ')}</span><span>{form.support_hours}</span></motion.div>
      </div>
    </section>
  )
}

function Editor({ saved, canEdit, reload }) {
  const { say, fail } = useAdmin()
  const was = formFromServer(saved)
  const [form, setForm] = useState(was)
  const [busy, setBusy] = useState(false)
  const field = (key, more) => ({ value: form[key], maxLength: LIMITS[key], disabled: !canEdit, onChange: (value) => setForm({ ...form, [key]: value }), ...more })
  const wrong = Object.values(validateForm(form))[0]
  const save = async () => {
    setBusy(true)
    try {
      const { data } = await api.put(URL, toPayload(form))
      setForm(formFromServer(data))
      say('The sign-in page is saved')
      await reload()
    } catch (err) { fail(err) }
    setBusy(false)
  }
  return (
    <>
      <div className="adm-signpage">
        <Live form={form} />
        <section className="adm-card adm-signform" aria-label="Words on the sign-in page">
          <header className="adm-split"><h2>Message to everyone</h2><Switch label="Show the message" on={form.notice_enabled} disabled={!canEdit} onChange={(on) => setForm({ ...form, notice_enabled: on })} /></header>
          <div className={form.notice_enabled ? '' : 'is-dim'}>
            <Line label="Message" {...field('notice_text')} />
            <div className="adm-pair is-roomy"><Line label="Show from" note="Tehran time" type="datetime-local" {...field('notice_from')} /><Line label="Until" note="Tehran time" type="datetime-local" {...field('notice_to')} /></div>
          </div>
          <h2>Who to ask for help</h2>
          <div className="adm-pair"><Line label="Name" {...field('support_name')} /><Line label="Hours" {...field('support_hours')} /></div>
          <div className="adm-pair is-roomy"><Line label="Email" {...field('support_email')} /><Line label="Phone" type="tel" {...field('support_phone')} /></div>
          <p className="adm-hint">{lastSavedText(saved)}</p>
        </section>
      </div>
      {isDirty(form, was) && <SaveBar disabled={Boolean(wrong)} busy={busy} onSave={save} onDiscard={() => setForm(was)}>{wrong || <b>Not saved yet</b>}</SaveBar>}
    </>
  )
}

/** Admin > Sign-in page: as people see it, beside the words that can change. */
export default function SignInPage() {
  const { user } = useAuth()
  const { data, error, reload } = useReads([{ url: URL }])
  return (
    <AdminPage title="Sign-in page">
      <div className="adm-place is-fit">
        {data ? <Editor saved={data[0]} canEdit={can(user, F.SIGNIN_SETTINGS, 'edit')} reload={reload} /> : <PageWait error={error} onRetry={reload} />}
      </div>
    </AdminPage>
  )
}
