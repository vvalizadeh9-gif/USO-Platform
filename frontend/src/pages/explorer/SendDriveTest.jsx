import { useMemo, useRef, useState } from 'react'
import DetailsDrawer from '../../components/insights-kit/DetailsDrawer'
import Glyph from '../../components/insights-kit/Glyph'
import AskDialog from '../../components/work-kit/AskDialog'
import { useToast } from '../../context/ToastContext'
import { detailMessage } from '../../lib/apiError'
import { submitDriveTest } from '../../lib/driveTestSubmit'
import { dtDateError, parseDtDate, tehranTodayIso } from '../../lib/dtDate'
import { isGood } from '../dtapp/package/kpis'
import SendBar from '../dtapp/package/SendBar'
import SiteZip from '../dtapp/package/SiteZip'
import { reportsOf, useSitePackages } from '../dtapp/package/useSitePackages'
import ZipHelp from '../dtapp/package/ZipHelp'
import ZipPicker from '../dtapp/package/ZipPicker'
import { rowsToSend } from '../dtapp/reportRows'
import '../../styles/site-package.css'

const NONE = []

/** The site as the drive test form knows it. */
const siteOf = ({ id, site_code, workflow, villages }) => ({
  work_item_id: id, site_code, villages: workflow.ssv_villages ?? villages, ssv_ready: workflow.ssv_ready, ssv_kept: workflow.ssv_kept ?? NONE,
})

/** The PM sends a drive test for a contractor: the same ZIP, KPIs and date as
 * on the contractor's page. The server checks it all again. */
export default function SendDriveTest({ record, onClose, onDone }) {
  const toast = useToast()
  const packs = useSitePackages()
  const [form, setForm] = useState({ date: '', comment: '' })
  const [busy, setBusy] = useState(false)
  const [help, setHelp] = useState(null)
  const [asking, setAsking] = useState(false)
  const picker = useRef(null)
  const today = useMemo(() => tehranTodayIso(), [])
  const site = useMemo(() => siteOf(record), [record])
  const pack = packs.of(site.work_item_id)
  const rows = useMemo(() => rowsToSend(site.villages, reportsOf(site, pack), site.ssv_kept), [site, pack])
  const again = Boolean(record.workflow.dt_sent_back)
  const dateError = dtDateError(form.date, { today, onAir: record.general.on_air_date })
  const mayClose = () => {
    if (!pack && !form.date && !form.comment) return true
    setAsking(true)
    return false
  }

  const send = async () => {
    setBusy(true)
    try {
      await submitDriveTest(site.work_item_id, { execution_date: parseDtDate(form.date), comment: again ? form.comment.trim() : undefined })
      toast.success(`${site.site_code} is sent for approval`)
      onDone()
    } catch (err) {
      toast.error('Not sent', detailMessage(err, 'Try again.'))
      setBusy(false)
    }
  }

  return (
    <>
      <DetailsDrawer className="xp-panel is-send" path={[{ key: 'send', name: 'Send drive test' }]} onClose={onClose} mayClose={mayClose}
        summary={`${site.site_code}, for ${record.general.dt_contractor}`}
        tools={<button type="button" className="ik-second-button" onClick={() => setHelp('steps')}><Glyph name="info" size={16} />Help</button>}
        bottom={(
          <div className="ik-page sp-part">
            <SendBar form={form} dateError={dateError} needsComment={again} today={today} isReady={rows.length > 0 && rows.every(isGood)} isSending={busy}
              onChange={(patch) => setForm((old) => ({ ...old, ...patch }))} onSend={send} />
          </div>
        )}>
        <SiteZip site={site} pack={pack} rows={rows} technologies={record.general.requested_technology} isEditable={!busy} hasDate={!dateError}
          onChoose={() => picker.current.click()} onContinue={() => packs.resume(site.work_item_id)} onStop={() => packs.remove(site.work_item_id)} onHelp={() => setHelp('errors')} />
      </DetailsDrawer>
      <ZipPicker ref={picker} onPick={(file) => packs.add(site.work_item_id, file)} />
      {help && <ZipHelp kind={help} site={site} onClose={() => setHelp(null)} />}
      {asking && <AskDialog title="Leave without sending?" text="The upload is lost." yes="Leave" no="Stay" onYes={onClose} onNo={() => setAsking(false)} />}
    </>
  )
}
