import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useDialogFocus } from '../useDialogFocus'
import Icon from '../Icon'
import Glyph from './Glyph'
import { reducedMotion } from '../../lib/motionPreference'

/** As long as ik-side-out in insights-kit.css. */
const LEAVE_MS = 180

/** Closing, after the sheet has slid out when it leaves by the side. */
function useLeave(bySide, onClose) {
  const [leaving, setLeaving] = useState(false)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!leaving) return undefined
    const timer = setTimeout(() => closeRef.current(), LEAVE_MS)
    return () => clearTimeout(timer)
  }, [leaving])
  const close = useCallback(() => {
    if (bySide && !reducedMotion()) setLeaving(true)
    else closeRef.current()
  }, [bySide])
  return { leaving, close }
}

/**
 * The details of one figure: a white sheet at the right, over the page. Esc
 * and the scrim close it, and focus goes back to the card it came from.
 *
 * @param {{ path: { key: string, name: string }[], onStep: (i: number) => void, summary: React.ReactNode,
 *   onClose: () => void, footer: React.ReactNode, children: React.ReactNode, onBack?: () => void,
 *   top?: React.ReactNode, bottom?: React.ReactNode, bySide?: boolean, tools?: React.ReactNode, className?: string }} props
 *   path: the steps to here; the last one is the title.
 *   footer: its buttons; left out when there are none.
 *   onBack: an arrow before the title, instead of a path of steps.
 *   top, bottom: what stays in view above and below the part that scrolls.
 *   bySide: the sheet slides in from the side, and out again.
 *   tools: buttons beside Close. className: on the root, for a page's own width.
 */
export default function DetailsDrawer({ path, onStep, summary, onClose, footer, children, onBack, top, bottom, bySide = false, tools, className = '' }) {
  const id = useId()
  const panelRef = useRef(null)
  const titleRef = useRef(null)
  const { leaving, close } = useLeave(bySide, onClose)
  useDialogFocus(true, panelRef, close)
  // The row that was pressed is gone after a step, so the title takes focus.
  const here = path.map((step) => step.key).join('/')
  useEffect(() => titleRef.current?.focus(), [here])
  const back = path.slice(0, -1)
  return createPortal(
    <div className={`ik-drawer-root${bySide ? ' is-by-side' : ''}${leaving ? ' is-leaving' : ''} ${className}`.trim()}>
      <div className="ik-scrim" onClick={close} data-testid="scrim" />
      <div ref={panelRef} className="ik-drawer" role="dialog" aria-modal="true" aria-labelledby={id}>
        <header>
          {onBack && <button type="button" className="ik-icon-button" aria-label="Back" title="Back" onClick={onBack}><Glyph name="left" /></button>}
          <div>
            {back.length > 0 && (
              <nav aria-label="Path">
                {back.map((step, i) => (
                  <span key={step.key}>
                    {i > 0 && <span aria-hidden="true">/</span>}
                    <button type="button" onClick={() => onStep(i)}>{step.name}</button>
                  </span>
                ))}
              </nav>
            )}
            <h2 id={id} ref={titleRef} tabIndex={-1}>{path[path.length - 1].name}</h2>
            {summary && <p>{summary}</p>}
          </div>
          {tools}
          <button type="button" className="ik-icon-button" aria-label="Close" onClick={close}><Glyph name="close" /></button>
        </header>
        {top}
        <div className="ik-drawer-body" tabIndex={0} role="region" aria-labelledby={id}>{children}</div>
        {bottom}
        {footer && <footer>{footer}</footer>}
      </div>
    </div>,
    document.body,
  )
}

/** One way to break the figure down. A row opens that part; without `onOpen` it only shows it.
 * @param {{ title: string, rows: { key: string, name: string, n: number }[], onOpen?: (key: string) => void }} props */
export function BreakdownSection({ title, rows, onOpen, format }) {
  const total = rows.reduce((sum, row) => sum + row.n, 0)
  const most = Math.max(1, ...rows.map((row) => row.n))
  return (
    <section className="ik-breakdown">
      <h3>{title}</h3>
      {rows.map((row) => {
        const body = (
          <>
            <span title={row.name}>{row.name}</span>
            <u aria-hidden="true"><i style={{ width: `${(row.n / most) * 100}%` }} /></u>
            <b>{format(row.n)}</b>
            <small>{total ? Math.round((row.n / total) * 100) : 0}%</small>
          </>
        )
        return onOpen
          ? <button key={row.key} type="button" onClick={() => onOpen(row.key)}>{body}</button>
          : <div key={row.key}>{body}</div>
      })}
    </section>
  )
}

/** The drawer's two buttons: Export (when allowed) and the main one, which is
 * a link when it leads to another page (`to`) and left out without a name. */
export function DrawerButtons({ onExport, exporting, main, onMain, to, back = false }) {
  return (
    <>
      {onExport && (
        <button type="button" className="ik-second-button" aria-busy={exporting} onClick={exporting ? undefined : onExport}>
          <Icon name="download" size={20} />{exporting ? 'Preparing' : 'Export'}
        </button>
      )}
      {to && <Link className="ik-main-button" to={to}>{main}<Glyph name="arrow" size={18} /></Link>}
      {main && !to && (
        <button type="button" className="ik-main-button" onClick={onMain}>
          {back && <Glyph name="left" size={18} />}{main}{!back && <Glyph name="arrow" size={18} />}
        </button>
      )}
    </>
  )
}
