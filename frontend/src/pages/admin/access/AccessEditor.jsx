import { useMemo, useState } from 'react'
import Glyph from '../../../components/insights-kit/Glyph'
import { Switch } from '../kit/parts'
import { LEVELS, LEVEL_NAME, appsOf, upTo } from './apps'

/** Off, See or Change; what a tab cannot give has no button. */
function Level({ label, value, levels, wide, disabled, onChange }) {
  return (
    <span className={`adm-level${wide ? '' : ' is-two'}`} role="group" aria-label={label}>
      {LEVELS.slice(0, wide ? 3 : 2).map((level) => (level === 'none' || levels.includes(level)
        ? <button key={level} type="button" aria-pressed={value === level} disabled={disabled} onClick={() => value !== level && onChange(level)}>{LEVEL_NAME[level]}</button>
        : <i key={level} />))}
    </span>
  )
}

/**
 * UEP's apps on the left, the tabs of one app on the right. `can` and `base`
 * are `{ tab: level }`; `base` is what a changed tab is marked against and
 * what an app gets back when it is switched on.
 */
export default function AccessEditor({ catalogue, can, base, onChange, disabled = false }) {
  const apps = useMemo(() => appsOf(catalogue), [catalogue])
  const [at, setAt] = useState(apps[0].id)
  const app = apps.find((a) => a.id === at)
  const level = (tab, from = can) => from[tab.key] ?? 'none'
  const open = (a) => a.tabs.filter((tab) => level(tab) !== 'none').length
  const all = (a, to) => onChange({ ...can, ...Object.fromEntries(a.tabs.map((tab) => [tab.key, to(tab)])) })
  const flip = (a, on) => {
    setAt(a.id)
    if (!on) return all(a, () => 'none')
    const had = a.tabs.some((tab) => level(tab, base) !== 'none')
    return all(a, (tab) => (had ? level(tab, base) : upTo(tab, 'view')))
  }
  const summary = (a) => {
    const n = open(a)
    if (n === 0) return 'Off'
    return n === a.tabs.length ? 'All tabs' : `${n} of ${a.tabs.length} tabs`
  }
  const wide = app.tabs.some((tab) => tab.levels.includes('edit'))
  const same = LEVELS.find((l) => app.tabs.every((tab) => level(tab) === upTo(tab, l))) ?? null
  return (
    <div className="adm-access">
      <ul className="adm-apps" aria-label="Apps">
        {apps.map((a) => (
          <li key={a.id} className={at === a.id ? 'is-at' : ''}>
            <button type="button" aria-pressed={at === a.id} onClick={() => setAt(a.id)}><Glyph name={a.icon} size={22} /><span><b>{a.name}</b><small>{summary(a)}</small></span></button>
            <Switch label={`${a.name} app`} on={open(a) > 0} disabled={disabled} onChange={(on) => flip(a, on)} />
          </li>
        ))}
      </ul>
      <div className="adm-pages" key={at}>
        <header>
          <div><h2>{app.name}</h2><p>{app.does}</p></div>
          <span><small>All tabs</small><Level label={`All of ${app.name}`} value={same} levels={LEVELS} wide={wide} disabled={disabled} onChange={(to) => all(app, (tab) => upTo(tab, to))} /></span>
        </header>
        {app.groups.map((group) => (
          <ul key={group[0].key}>
            {group.map((tab) => (
              <li key={tab.key}>
                <span title={tab.about}>{tab.name}{level(tab, base) !== level(tab) && <em title={`The role has: ${LEVEL_NAME[level(tab, base)].toLowerCase()}`}>Changed</em>}</span>
                <Level label={`${app.name}: ${tab.name}`} value={level(tab)} levels={tab.levels} wide={wide} disabled={disabled} onChange={(to) => onChange({ ...can, [tab.key]: to })} />
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  )
}
