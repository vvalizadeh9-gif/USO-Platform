import { useLayoutEffect, useRef, useState } from 'react'
import FullText from '../../components/insights-kit/FullText'
import Glyph from '../../components/insights-kit/Glyph'
import { Fa } from '../../components/work/parts'
import { plural } from './explorerModel'
import { typeLabel } from './listModel'
import ProvinceMap from './ProvinceMap'
import VillageTag from './VillageTag'
import { provinceName } from '../../lib/provinceNames'

/** How many villages fit on two lines, leaving room for "+n more". Everything
 * is drawn first, then the overflow is cut. */
function useTwoLines(listRef, count) {
  const [shown, setShown] = useState(count)
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return undefined
    const fit = () => {
      const items = [...list.children].filter((el) => !el.dataset.more)
      if (!items.length) return
      const lines = [...new Set(items.map((el) => el.offsetTop))]
      if (lines.length <= 2) return
      const inside = items.filter((el) => el.offsetTop <= lines[1]).length
      setShown(Math.max(1, inside - 1))
    }
    const again = () => {
      setShown(count)
      requestAnimationFrame(() => requestAnimationFrame(fit))
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return undefined
    let width = list.parentElement.clientWidth
    const observer = new ResizeObserver(() => {
      if (list.parentElement.clientWidth === width) return
      width = list.parentElement.clientWidth
      again()
    })
    observer.observe(list.parentElement)
    document.fonts?.ready.then(again)
    return () => observer.disconnect()
  }, [listRef, count])
  return shown
}

function Villages({ villages, started, lit, onLight, onMore }) {
  const listRef = useRef(null)
  const shown = useTwoLines(listRef, villages.length)
  const more = villages.length - shown
  return (
    <div className="xp-target">
      <h3>{plural(villages.length, 'target village')}</h3>
      <div className="xp-chips" ref={listRef} role="group" aria-label="Target villages">
        {villages.slice(0, shown).map((v) => (
          <VillageTag key={v.id} village={v} pressed={lit === v.code} onClick={started ? () => onLight(lit === v.code ? null : v.code) : undefined} />
        ))}
        {more > 0 && <button type="button" className="xp-village is-more" data-more="true" onClick={onMore}>+{more} more</button>}
      </div>
    </div>
  )
}

function Contractor({ icon, name, role }) {
  return (
    <div className="xp-firm">
      <Glyph name={icon} size={24} />
      <span>{name ? <b><FullText text={name}><Fa>{name}</Fa></FullText></b> : <b className="xp-none">Not assigned</b>}<small>{role}</small></span>
    </div>
  )
}

/** The site in one card: where it is, its target villages, what it is, and
 * its two contractors. */
export default function SitePassport({ record, lit, onLight, onMore }) {
  const { general: g, villages, acceptance_started: started } = record
  return (
    <section className="ik-card xp-passport-card" aria-labelledby="xp-passport">
      <h2 id="xp-passport" className="sr-only">Site passport</h2>
      <div className="xp-passport">
        <div className="xp-where">
          <ProvinceMap province={g.province} />
          <span><small>Province</small><b>{provinceName(g.province)}</b></span>
        </div>
        <Villages villages={villages} started={started} lit={lit} onLight={onLight} onMore={onMore} />
        <dl className="xp-kind">
          <div><dt>Site type</dt><dd>{typeLabel(g.site_type) || '—'}</dd></div>
          <div><dt>Technology</dt><dd>{g.requested_technology.join(', ') || '—'}</dd></div>
        </dl>
        <div className="xp-firms">
          <Contractor icon="mast" name={g.site_contractor} role="Site contractor" />
          <Contractor icon="car" name={g.dt_contractor} role="DT contractor" />
        </div>
      </div>
    </section>
  )
}
