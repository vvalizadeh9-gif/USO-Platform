import Glyph from '../../components/insights-kit/Glyph'
import { useTip } from '../../components/insights-kit/tip'
import { useOpenSite } from './sitePanelContext'
import { plural } from './words'
import ProvinceCell from '../../components/ProvinceCell'
import { provinceName } from '../../lib/provinceNames'

/** Persian text, in its own direction. */
export const Fa = ({ children }) => <bdi lang="fa">{children}</bdi>

/** @param {{ tone?: '' | 'bad' | 'soon', children: React.ReactNode }} props */
export const Chip = ({ tone, title, children }) => <span className={`dta-chip${tone ? ` is-${tone}` : ''}`} title={title}>{children}</span>

/** "Round 2": the site came back, and its history says why. */
export function RoundChip({ site, round }) {
  const openSite = useOpenSite()
  if (!(round > 1)) return null
  return (
    <button type="button" className="dta-chip" title={`History of ${site.site_code}`} aria-label={`Round ${round}, history of ${site.site_code}`}
      onClick={(e) => { e.stopPropagation(); openSite(site) }}>
      Round {round}
    </button>
  )
}

/** A site's code, which opens its history, and a chip beside it. */
export function SiteCell({ site, children }) {
  const openSite = useOpenSite()
  return (
    <span className="dta-site">
      <button type="button" className="dta-code" title={`History of ${site.site_code}`} onClick={(e) => { e.stopPropagation(); openSite(site) }}>
        {site.site_code || `#${site.work_item_id}`}
      </button>
      {children}
    </span>
  )
}

/** How many villages, and which ones in a tip. */
export function VillagesCell({ villages = [] }) {
  const tip = useTip()
  if (!villages.length) return <span className="dta-quiet">0</span>
  const names = villages.map((v) => v.name || v.code)
  return (
    <span className="dta-villages" {...tip({ rows: names.slice(0, 12).map((label) => ({ label })) })}>
      {villages.length}<span className="sr-only">: {names.join(', ')}</span>
    </span>
  )
}

const share = (n, scale) => `${Math.min(100, (n / scale) * 100)}%`

/** The longest bar of a list, so every bar in it can be compared. */
export const waitScale = (rows, daysOf, allowedOf) => Math.max(1, ...rows.flatMap((row) => [daysOf(row) ?? 0, allowedOf(row) ?? 0])) * 1.04

/** Days waited against the days allowed: grey up to the line, red after it. */
export function WaitCell({ days, allowed, scale }) {
  const tip = useTip()
  if (days == null) return <span className="dta-quiet">Not known</span>
  const whole = Math.floor(days)
  if (!allowed) return <span className="dta-wait"><u><i style={{ width: share(whole, scale) }} /></u><b>{whole}</b></span>
  const over = whole - allowed
  const rest = over > 0 ? `${plural(over, 'day')} late` : `${plural(-over, 'day')} left`
  return (
    <span className={`dta-wait${over > 0 ? ' is-late' : ''}`} {...tip({ rows: [{ label: `${plural(whole, 'day')} of ${allowed} allowed` }, { label: rest }] })}>
      <u style={{ '--max': share(allowed, scale) }}>
        <i style={{ width: share(Math.min(whole, allowed), scale) }} />
        {over > 0 && <i className="is-over" style={{ left: share(allowed, scale), width: share(over, scale) }} />}
      </u>
      <b>{whole}</b>
      {over > 0 && <span className="sr-only">days, late</span>}
    </span>
  )
}

/** A result in one word with its icon, and quiet words after it. */
export function Outcome({ good, icon, children, note }) {
  return (
    <span className={`dta-outcome ${good ? 'is-good' : 'is-bad'}`}>
      <Glyph name={icon ?? (good ? 'tick' : 'close')} size={18} /><b>{children}</b>
      {note && <span title={typeof note === 'string' ? note : undefined}>{note}</span>}
    </span>
  )
}

/** Facts of one site, two in a line. @param {{ facts: [string, React.ReactNode][], three?: boolean }} props */
export function Facts({ facts, three = false }) {
  return (
    <dl className={`dta-facts${three ? ' is-three' : ''}`}>
      {facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value || '—'}</dd></div>)}
    </dl>
  )
}

/** The column every list starts with. @param {(row: object) => React.ReactNode} [chip] */
export const siteColumn = (chip) => ({
  key: 'site', label: 'Site', className: chip ? 'dta-c-site' : 'dta-c-code', cell: (row) => <SiteCell site={row}>{chip?.(row)}</SiteCell>,
})
export const VILLAGES_COLUMN = { key: 'villages', label: 'Villages', className: 'dta-c-villages', cell: (row) => <VillagesCell villages={row.villages} /> }
export const PROVINCE_COLUMN = { key: 'province', label: 'Province', className: 'dta-c-province', cell: (row) => <ProvinceCell name={row.province} /> }

/** The head of a waiting column: "Waiting of 2 days". */
export const waitLabel = (name, allowed) => (
  <>{name} {allowed ? <small><span className="dta-long">of {plural(allowed, 'day')}</span><span className="dta-short">days</span></small> : <small>days</small>}</>
)

/** What the shared columns are sorted by. */
export const BASE_VALUES = {
  site: (row) => row.site_code || '',
  villages: (row) => (row.villages || []).length,
  province: (row) => provinceName(row.province),
}

const MARK = { good: 'tick', bad: 'close', work: 'eye', start: 'clock' }

/** How many of each result: a shape and a number, so it reads without words
 * and without colour. @param {{ parts: { tone: string, count: number, words: string }[] }} props */
export function Marks({ parts }) {
  const tip = useTip()
  return (
    <span className="dta-marks" {...tip({ rows: parts.map((part) => ({ label: `${part.count} ${part.words.toLowerCase()}` })) })}>
      {parts.filter((part) => part.count > 0 && MARK[part.tone]).map((part) => <span key={part.tone} className={`is-${part.tone}`}><Glyph name={MARK[part.tone]} size={16} />{part.count}<span className="sr-only"> {part.words}</span></span>)}
    </span>
  )
}
