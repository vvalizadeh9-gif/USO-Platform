import { useCallback, useRef, useState } from 'react'
import DetailsDrawer from '../../../components/insights-kit/DetailsDrawer'
import Glyph from '../../../components/insights-kit/Glyph'
import Reveal from '../../../components/work-kit/Reveal'
import { detailMessage } from '../../../lib/apiError'
import { copyText } from '../../../lib/copyText'
import { formatBytes } from '../../../lib/numbers'
import { provinceName } from '../../../lib/provinceNames'
import { shamsiDay } from '../../../lib/shamsi'
import { Fa } from '../cells'
import { HistoryState } from '../SiteHistory'
import { useLoad } from '../useLoad'
import { plural } from '../words'
import * as api from './api'
import { pasteText, shareMessage } from './format'
import { useSubmissions } from './submissionsContext'

const LINK_DAYS = 7

/** Opens the Share panel for these villages.
 * @param {{ villageIds: number[], batch?: number, from: string, counted?: boolean }} props
 *   batch: when they are the whole of it. counted: the button says how many. */
export function ShareButton({ villageIds, batch, from, counted = false }) {
  const { openPanel } = useSubmissions()
  const n = villageIds.length
  return (
    <button type="button" className="ik-second-button" disabled={!n} onClick={() => openPanel({ kind: 'share', villageIds, batch, from })}>
      <Glyph name="link" size={18} />Share{counted && n > 0 && ` ${plural(n, 'village')}`}
    </button>
  )
}

function FileRow({ icon, name, note, children }) {
  return (
    <li>
      <Glyph name={icon} size={20} />
      <span className="dta-two"><b>{name}</b><small>{note}</small></span>
      <span className="dta-do">{children}</span>
    </li>
  )
}

function LinkSection({ link, busy, onMake, onCopy, onEnd }) {
  if (!link) {
    return (
      <section>
        <h3>SSV link</h3>
        <button type="button" className="ik-second-button" disabled={busy} aria-busy={busy || undefined} onClick={onMake}><Glyph name="link" size={18} />Make a {LINK_DAYS}-day link</button>
        <p>For people who can sign in to Submissions. They get the ZIP below.</p>
      </section>
    )
  }
  return (
    <section>
      <h3>SSV link</h3>
      <Reveal>
        <span className="dta-link-line">
          <input type="text" readOnly value={api.packageUrl(link.token)} aria-label="SSV link" onFocus={(e) => e.target.select()} />
          <button type="button" className="ik-second-button" onClick={onCopy}><Glyph name="copy" size={18} />Copy</button>
        </span>
        <p>Ends {shamsiDay(link.expires_at)}. Each download is recorded. <button type="button" className="wk-link" disabled={busy} onClick={onEnd}>Turn off</button></p>
      </Reveal>
    </section>
  )
}

const reportWords = ({ reports, villages }) => (reports === villages ? plural(reports, 'report') : `${reports} of ${plural(villages, 'report')}`)

/** The rows of the paste table as the panel lists them: from its own columns,
 * so the panel and the Excel file never tell two stories. */
const HEAD = { province: 'استان', code: 'کد آبادی', name: 'آبادی های تحت پوشش', site: 'Site ID' }
function villagesOf([head, ...lines]) {
  const at = Object.fromEntries(Object.entries(HEAD).map(([key, title]) => [key, head.indexOf(title)]))
  return lines.map((line) => ({ village_code: line[at.code], village_name: line[at.name], province: line[at.province], site_code: line[at.site] }))
}

/** What the panel does, one step at a time; its foot says how it went, as the
 * panel covers the page's own message. */
function useSteps() {
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState({ text: '', bad: false })
  const run = useCallback(async (step, { before = '', done }) => {
    setBusy(true)
    setSaid({ text: before, bad: false })
    try {
      await step()
      setSaid({ text: done, bad: false })
    } catch (err) {
      setSaid({ text: detailMessage(err, err.message), bad: true })
    } finally {
      setBusy(false)
    }
  }, [])
  return { busy, said, run }
}

/**
 * Share chosen villages of Submissions (UEP-83): a link to their SSV files for
 * seven days, their data in Excel, and a ZIP with both.
 *
 * @param {{ villageIds: number[], batch?: number, from: string, onClose: () => void }} props
 */
export default function SharePanel({ villageIds, batch, from, onClose }) {
  const { canAct } = useSubmissions()
  const chosen = { village_ids: villageIds, ...(batch ? { batch } : {}) }
  const { data, error, reload } = useLoad(() => api.fetchShare(chosen), JSON.stringify(chosen))
  const { busy, said, run } = useSteps()
  const hostRef = useRef(null)
  const rows = data ? villagesOf(data.table) : []

  const copy = (text, done) => run(() => copyText(text, hostRef.current).catch(() => { throw new Error('Not copied. Please try again.') }), { done })
  const copyMessage = () => run(async () => {
    const link = data.link ?? await api.makeLink(chosen)
    const text = shareMessage({ ...data, url: api.packageUrl(link.token), until: shamsiDay(link.expires_at), rows })
    await copyText(text, hostRef.current)
    if (!data.link) await reload()
  }, { done: 'Message with the link copied' })

  return (
    <DetailsDrawer path={[{ key: 'share', name: `Share ${plural(villageIds.length, 'village')}` }]} onStep={onClose} onClose={onClose}
      summary={data ? `${plural(data.sites, 'site')}, ${from}` : from}
      footer={(
        <>
          <span role="status" className={`dta-said${said.bad ? ' is-bad' : ''}`}>{said.text}</span>
          {canAct && <button type="button" className="ik-main-button" disabled={!data?.reports || busy} onClick={copyMessage}>Copy message</button>}
        </>
      )}>
      <div ref={hostRef} className="dta-share">
        {!data ? <HistoryState error={error} onRetry={reload} what="This list" /> : (
          <>
            {canAct && data.reports > 0 && (
              <LinkSection link={data.link} busy={busy} onCopy={() => copy(api.packageUrl(data.link.token), 'Link copied')}
                onMake={() => run(async () => { await api.makeLink(chosen); await reload() }, { done: 'The link is ready' })}
                onEnd={() => run(async () => { await api.turnOffLink(data.link.id); await reload() }, { done: 'The link is off' })} />
            )}
            <section>
              <h3>Files</h3>
              <ul className="dta-give">
                <FileRow icon="table" name="Village data" note={`Excel for ICT, ${plural(data.villages, 'row')}`}>
                  <button type="button" className="ik-second-button" aria-label="Copy the village data" disabled={busy} onClick={() => copy(pasteText(data.table), 'Copied, paste it in Excel or a mail')}>Copy</button>
                  <button type="button" className="ik-second-button" aria-label="Download the village data" disabled={busy}
                    onClick={() => run(() => api.saveShareExcel(chosen, data.excel_name), { before: 'Preparing the Excel file', done: `${data.excel_name} saved` })}>Download</button>
                </FileRow>
                {canAct && data.parts.map((part, i) => (
                  <FileRow key={part.part} icon="file" name={data.parts.length > 1 ? `SSV files, part ${part.part} of ${data.parts.length}` : 'SSV files'}
                    note={i ? part.provinces?.map(provinceName).join(', ') : `ZIP, ${reportWords(data)} and the Excel, ${formatBytes(data.size_bytes)}`}>
                    <button type="button" className="ik-second-button" aria-label={`Download ${part.name}`} disabled={!data.reports || busy}
                      onClick={() => run(() => api.saveShareZip(chosen, part.part, part.name), { before: 'Preparing the ZIP', done: `${part.name} saved` })}>Download</button>
                  </FileRow>
                ))}
              </ul>
            </section>
            <section>
              <h3>{plural(rows.length, 'village')}</h3>
              <ul className="dta-reports">
                {rows.map((r, i) => (
                  <li key={`${r.village_code}-${i}`}>
                    <span className="dta-two"><b><Fa>{r.village_name}</Fa></b><small>Village {r.village_code}</small></span>
                    <span className="dta-where"><b>{r.site_code}</b><small>{provinceName(r.province)}</small></span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </DetailsDrawer>
  )
}
