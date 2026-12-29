import { useMemo, useState } from 'react'
import CountUp from '../../components/work-kit/CountUp'
import GrowBar from '../../components/work-kit/GrowBar'
import WorkCard from '../../components/work-kit/WorkCard'
import { suggestContractor } from '../../lib/suggestContractor'
import { previousContractor, villagesToAssign } from './assignProcess'
import { Fa } from './cells'
import { useRadioKeys } from './useRadioKeys'
import { plural, shortDay } from './words'

const DAY_MS = 86400000
const byLoad = (a, b) => b.open - a.open || a.name.localeCompare(b.name)

/** Who gets these sites unless the person says otherwise, and why. */
function suggestionFor(sites, contractors) {
  if (!sites.length) return null
  const last = contractors.find((c) => c.contractor_id === previousContractor(sites))
  if (last) return { contractor: last, why: 'Checked before' }
  const covers = suggestContractor(contractors, new Set(sites.map((site) => site.province)))
  return covers && { contractor: covers, why: 'Suggested' }
}

function ContractorRow({ contractor: c, added, most, why, on, first, onPick }) {
  const size = (n) => (n / most) * 100
  return (
    <button type="button" role="radio" aria-checked={on} tabIndex={on || first ? 0 : -1} onClick={() => onPick(c.contractor_id)}
      aria-label={`${c.name}, holds ${plural(c.open, 'site')}${why ? `, ${why.toLowerCase()}` : ''}`}>
      <i className="dta-dot" />
      <span className="dta-who-name"><Fa>{c.name}</Fa>{why && <small>{why}</small>}</span>
      <span className="dta-lane"><GrowBar value={size(c.open)} /><GrowBar className="is-new" value={size(added)} /></span>
      <b><CountUp value={c.open + added} /></b>
    </button>
  )
}

const ASSIGN_WORDS = { title: 'Assign to', does: 'Assign', idle: 'Tick sites in the list' }

/**
 * The card beside an Assign list: what each contractor holds now, what the
 * ticked sites would add, and the one button that assigns (UEP-83).
 * `children` are fields above the button; `blocked` while one still waits.
 */
export default function ContractorCard({ sites, contractors, dueDays, busy, onAssign, onClear, words = ASSIGN_WORDS, blocked = false, children }) {
  const [picked, setPicked] = useState(null)
  const rows = useMemo(() => [...contractors].sort(byLoad), [contractors])
  const suggestion = useMemo(() => suggestionFor(sites, contractors), [sites, contractors])
  const chosen = contractors.find((c) => c.contractor_id === picked) ?? suggestion?.contractor ?? null
  const most = Math.max(1, ...rows.map((c) => c.open)) + Math.max(sites.length, 6)
  const villages = sites.reduce((n, site) => n + villagesToAssign(site), 0)
  const onKeyDown = useRadioKeys()
  const ready = sites.length > 0 && chosen && !busy && !blocked
  const assign = async () => { if (await onAssign(chosen)) setPicked(null) }

  return (
    <WorkCard label={words.title} className="dta-act"
      head={(
        <header className="dta-head">
          <h2>{words.title}</h2>
          <span className="dta-legend"><span><i className="is-basket" />Holds now</span>{sites.length > 0 && <span><i className="is-ink" />New</span>}</span>
        </header>
      )}
      foot={(
        <>
          <p className="dta-foot-line">
            {sites.length
              ? <><span><b>{plural(sites.length, 'site')}</b>, {plural(villages, 'village')}</span><button type="button" className="wk-link" onClick={onClear}>Clear</button></>
              : words.idle}
            {sites.length > 0 && dueDays && <span className="is-end">Due {shortDay(new Date(Date.now() + dueDays * DAY_MS))}</span>}
          </p>
          {children}
          <button type="button" className="ik-main-button" disabled={!ready} aria-busy={busy || undefined} onClick={assign}>
            {sites.length && chosen ? <>{words.does} {sites.length} to <Fa>{chosen.name}</Fa></> : words.does}
          </button>
        </>
      )}>
      <div className="dta-who" role="radiogroup" aria-label="Contractor" onKeyDown={onKeyDown}>
        {rows.map((c, i) => {
          const on = c === chosen
          return (
            <ContractorRow key={c.contractor_id} contractor={c} on={on} first={!chosen && i === 0} most={most} added={on ? sites.length : 0}
              why={c === suggestion?.contractor ? suggestion.why : ''} onPick={setPicked} />
          )
        })}
      </div>
    </WorkCard>
  )
}
