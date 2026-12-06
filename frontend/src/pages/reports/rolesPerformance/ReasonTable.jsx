// One box of "Why not done yet": Drive test, ICT or CRA. A header with its
// status pill, a "Not done / Not approved" totals row, then one row per reason
// (or per owner). Names open the side panel; every count above zero is an
// export number.
import Icon from '../../../components/Icon'
import ExportCount from './ExportCount'
import { Num } from './parts'
import { boxRows, drillParams, headlineOf, isBad, rowAria } from './statusModel'

export default function ReasonTable({ column, meta, mode, own, scope, canExport, onOpen }) {
  const rows = boxRows(column, mode, own)
  const pending = column.pending
  const waiting = pending.villages > 0
  const headline = headlineOf(meta, own)
  const whole = { column: meta.key }

  const counts = (target, item, villages, sites) => {
    const params = drillParams(target, scope)
    return (
      <>
        <Tile value={villages} box={meta.short} item={item} params={params} unit="villages" enabled={canExport} />
        <Tile value={sites} box={meta.short} item={item} params={params} unit="sites" enabled={canExport} />
      </>
    )
  }

  return (
    <section className="st-box" data-edge={meta.edge} aria-label={own && meta.ownTitle ? meta.ownTitle : meta.title}>
      <header className="st-box-head">
        <span className="st-box-icon" aria-hidden="true"><Icon name={meta.icon} size={16} /></span>
        <h2 className="st-box-title">{meta.short}</h2>
        <span className={`st-pill ${waiting ? 'is-amber' : 'is-clear'}`}>{waiting ? meta.pill : 'Clear'}</span>
      </header>
      <div className="st-grid st-colhead" aria-hidden="true">
        <span />
        <span>Villages</span>
        <span>Sites</span>
      </div>
      <div className="st-grid st-headline">
        <OpenName onClick={() => onOpen(whole, headline)} className="st-headline-name">{headline}</OpenName>
        {counts(whole, headline, pending.villages, pending.sites)}
      </div>
      <div className="st-rows">
        {rows.length === 0 && <p className="st-none">Nothing is waiting here.</p>}
        {rows.map((r) => (
          <div key={r.key} className={`st-grid st-row${isBad(r) ? ' is-bad' : ''}`}>
            <OpenName
              aria-label={rowAria(r)}
              onClick={() => onOpen({ column: meta.key, ...r.drill }, r.name)}
              className={`st-name${r.persian ? ' rp-fa' : ''}`}
              dir={r.persian ? 'auto' : undefined}
            >
              {r.name}
            </OpenName>
            {counts({ column: meta.key, ...r.drill }, r.name, r.villages, r.sites)}
          </div>
        ))}
      </div>
    </section>
  )
}

/** A name that opens the side panel: cobalt text and a chevron on hover. */
function OpenName({ children, className = '', ...rest }) {
  return (
    <button type="button" className={`st-open ${className}`.trim()} {...rest}>
      <span>{children}</span>
      <Icon name="chevron--right" size={16} className="st-open-chev" />
    </button>
  )
}

/** A count in its tile: amber/grey for the totals row, grey/red for a row. */
function Tile({ value, ...exportProps }) {
  return (
    <Num className={`st-tile${value ? '' : ' is-zero'}`}>
      <ExportCount value={value} {...exportProps} />
    </Num>
  )
}
