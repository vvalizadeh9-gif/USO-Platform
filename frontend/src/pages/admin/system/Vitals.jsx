import { motion } from 'framer-motion'
import { useState } from 'react'
import api from '../../../api/client'
import Glyph from '../../../components/insights-kit/Glyph'
import CountUp from '../../../components/work-kit/CountUp'
import { useAdmin } from '../kit/adminContext'
import { Go, Line, Link, Quiet, Sheet } from '../kit/parts'
import { Nights, Ring } from '../kit/pictures'
import { dayText, daysAgo, momentText, plural } from '../kit/words'
import { areaPoints, formatBytes, formatGrowth, gaugeState } from './healthModel'

const WORD = { ok: 'Calm', amber: 'Watch it', red: 'Too high' }
const TONE = { amber: 'is-high', red: 'is-bad' }
const [WIDE, HIGH] = [300, 84]
const NAMES = { backend: 'API', frontend: 'Website' }

/** What runs, from the pods Kubernetes names, or only what UEP can see itself. */
export function partsOf(health) {
  const pods = health.app?.pods ?? []
  const names = [...new Set(pods.map((p) => p.component))]
  return [
    ...names.map((name) => ({ name: NAMES[name] ?? name, ok: pods.filter((p) => p.component === name).every((p) => p.ready) })),
    { name: 'Database', ok: health.db_status === 'ok' && !health.freshness?.migrations?.mismatch },
  ]
}

/** UEP's state in words, and how long it runs when Kubernetes says so. */
function Up({ health, onDetails }) {
  const up = health.app?.last_start ? daysAgo(health.app.last_start) : null
  return (
    <section className="adm-card is-wide" aria-label="Status">
      <header><h2>{health.summary.status === 'normal' ? 'System status: Normal' : health.summary.headline}</h2>{health.app?.version && <small>Version {health.app.version}</small>}</header>
      {up !== null && <p className="adm-up"><b>{up === 0 ? 'Started today' : plural(up, 'day')}</b>{up > 0 && ' without a restart'}</p>}
      <ul>
        {partsOf(health).map((p) => <li key={p.name} className={p.ok ? '' : 'is-bad'}><Glyph name={p.ok ? 'tick' : 'warning'} size={18} />{p.name}{!p.ok && ' has a problem'}</li>)}
        <li><Link onClick={onDetails}>Details</Link></li>
      </ul>
    </section>
  )
}

/** Only what is measured is shown. */
function Gauge({ name, gauge }) {
  const percent = gauge?.percent ?? null
  if (percent === null) return null
  const state = gaugeState(percent)
  return (
    <section className="adm-card" aria-label={name}>
      <h2>{name}</h2>
      <Ring share={percent / 100} size={124} tone={TONE[state]}><b><CountUp value={Math.round(percent)} />%</b><small>{WORD[state]}</small></Ring>
    </section>
  )
}

function Database({ database }) {
  const points = areaPoints(database.series, 'db_bytes', WIDE, HIGH)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('')
  return (
    <section className="adm-card" aria-label="Database">
      <header><h2>Database</h2><strong>{formatBytes(database.bytes)}</strong></header>
      {points.length > 1 && (
        <svg className="adm-growth" viewBox={`0 0 ${WIDE} ${HIGH}`} preserveAspectRatio="none" aria-hidden="true">
          <motion.path className="is-area" d={`${line}L${WIDE} ${HIGH}L0 ${HIGH}Z`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .32 }} />
          <motion.path d={line} initial={{ clipPath: 'inset(-4px 100% -4px 0px)' }} animate={{ clipPath: 'inset(-4px 0% -4px 0px)' }} transition={{ duration: .32 }} />
        </svg>
      )}
      <small>{points.length > 1 ? `${formatGrowth(database.growth_90d_bytes)} in ${plural(database.series.length, 'day')}` : 'The growth shows after a few days'}</small>
    </section>
  )
}

/** Today by the server's clock, which is the last day it accepts. */
const serverToday = () => new Date().toISOString().slice(0, 10)

function BackupSheet({ onConfirm, onClose }) {
  const [day, setDay] = useState(serverToday)
  const [note, setNote] = useState('')
  return (
    <Sheet label="Confirm a backup" onClose={onClose} foot={<><Go disabled={!day} onClick={() => onConfirm(day, note.trim() || null).then((ok) => { if (ok) onClose() })}>Confirm</Go><Quiet onClick={onClose}>Cancel</Quiet></>}>
      <h2 className="adm-huge">Confirm a backup</h2>
      <Line label="Day the backup was made" type="date" max={serverToday()} value={day} onChange={setDay} />
      <Line label="Note" note="optional" maxLength={500} value={note} onChange={setNote} />
    </Sheet>
  )
}

/** What the nightly backup says about itself (scripts/backup.sh). */
export function automaticText({ offsite, restore_tested_on: tested }) {
  const where = offsite ? 'A copy is on another machine' : 'Only on this server: set the second copy'
  return `${where}. ${tested ? `Restore tested ${dayText(tested)}` : 'Restore not tested yet'}`
}

function Backup({ backups, canEdit, reload }) {
  const { say, fail } = useAdmin()
  const [asking, setAsking] = useState(false)
  const days = backups.age_days
  const late = days === null || days > 1
  const confirm = async (date, note = null) => {
    try { await api.put('/admin/system-health/backup-confirmation', { date, note }); say('Backup confirmed'); await reload(); return true } catch (err) { fail(err); return false }
  }
  const said = days === null ? 'Never' : plural(days, 'day')
  const good = backups.automatic ? 'Made' : 'Confirmed'
  return (
    <section className="adm-card" aria-label="Backup">
      <header><h2>Backup</h2><strong className={late ? 'is-bad' : ''}>{late ? said : good}</strong></header>
      <Nights days={days ?? 14} />
      {late && canEdit && !backups.automatic && <Quiet onClick={() => confirm(serverToday())}>Confirm today&rsquo;s backup</Quiet>}
      <small>{backups.automatic ? automaticText(backups) : backups.confirmed_on ? `Confirmed by ${backups.entered_by ?? 'someone'}${backups.note ? `: ${backups.note}` : ''}` : 'Nobody confirmed a backup yet'}</small>
      {canEdit && !backups.automatic && <Link onClick={() => setAsking(true)}>Edit backup record</Link>}
      {asking && <BackupSheet onConfirm={confirm} onClose={() => setAsking(false)} />}
    </section>
  )
}

function HereToday({ usage }) {
  const most = Math.max(1, ...usage.series_14d.map((d) => d.active_users))
  return (
    <section className="adm-card is-wide" aria-label="Active users today">
      <header><h2>Active users today</h2><strong><CountUp value={usage.active_today} /></strong></header>
      <div className="adm-fortnight" role="img" aria-label={`People each day: ${usage.series_14d.map((d) => d.active_users).join(', ')}`}>
        {usage.series_14d.map((d, i) => <i key={d.day} title={`${d.day}: ${d.active_users}`} style={{ '--i': i, height: `${(d.active_users / most) * 100}%` }} />)}
      </div>
      <small>The last 14 days. {plural(usage.failed_logins_24h, 'failed sign-in')} and {plural(usage.errors_24h, 'error')} since yesterday.</small>
    </section>
  )
}

function Details({ health, onClose }) {
  const { app, database, freshness } = health
  const file = (f) => (f ? `${momentText(f.at)}, by ${f.by ?? 'someone'}` : 'Not yet')
  const rows = [
    ...(app ? [['Last start', app.last_start ? momentText(app.last_start) : 'Not known'], ['Restarts since yesterday', app.restarts_24h]] : []),
    ['Last CPM file', file(freshness.cpm)], ['Last Mojri list', file(freshness.mojri)],
    ['Database version', freshness.migrations.mismatch ? 'Does not match the program' : 'Up to date'],
    ['Uploaded files', formatBytes(database.files_bytes)],
  ]
  return (
    <Sheet label="System details" onClose={onClose}>
      <h2 className="adm-huge">Details</h2>
      {!health.kubernetes_connected && <p className="adm-hint">{health.kubernetes_message}</p>}
      <dl className="adm-facts">{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      <h3>Largest tables</h3>
      <dl className="adm-facts">{(database.largest_tables ?? []).map((t) => <div key={t.table}><dt>{t.table}</dt><dd>{formatBytes(t.bytes)}</dd></div>)}</dl>
    </Sheet>
  )
}

/** How UEP itself is doing. */
export default function Vitals({ health, canEdit, reload }) {
  const [details, setDetails] = useState(false)
  return (
    <div className="adm-vitals">
      <Up health={health} onDetails={() => setDetails(true)} />
      <Gauge name="Processor" gauge={health.resources?.cpu} />
      <Gauge name="Memory" gauge={health.resources?.memory} />
      <Database database={health.database} />
      <Backup backups={health.backups} canEdit={canEdit} reload={reload} />
      {health.usage && <HereToday usage={health.usage} />}
      {details && <Details health={health} onClose={() => setDetails(false)} />}
    </div>
  )
}
