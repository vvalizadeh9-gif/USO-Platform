import { useCallback, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon'
import UepMark from '../components/UepMark'
import AppLauncher from './AppLauncher'

/** The rail's brand block (UEP-47 §4): the yellow UEP mark linking Home,
 * the app launcher beside it and the collapse toggle. */
export default function RailBrand({ apps, collapsed, onToggle }) {
  const [open, setOpen] = useState(false)
  const launcherRef = useRef(null)
  const close = useCallback(() => setOpen(false), [])
  return (
    <div className="uep-rail-brand">
      <Link to="/home" className="uep-rail-logo" aria-label="UEP Home" data-tip="Home">
        <UepMark yellow size={22} />
        <span className="uep-rail-row-label">UEP</span>
      </Link>
      <button
        ref={launcherRef}
        type="button"
        className={`uep-rail-icon${open ? ' is-open' : ''}`}
        aria-label="App launcher"
        aria-expanded={open}
        data-tip="Apps"
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="switcher" size={14} />
      </button>
      <button
        type="button"
        className="uep-rail-icon uep-rail-collapse"
        aria-label={collapsed ? 'Expand the side bar' : 'Collapse the side bar'}
        aria-pressed={collapsed}
        data-tip={collapsed ? 'Expand' : 'Collapse'}
        onClick={onToggle}
      >
        <Icon name={collapsed ? 'side-panel--open' : 'side-panel--close'} size={14} />
      </button>
      {open && <AppLauncher apps={apps} onClose={close} openerRef={launcherRef} />}
    </div>
  )
}
