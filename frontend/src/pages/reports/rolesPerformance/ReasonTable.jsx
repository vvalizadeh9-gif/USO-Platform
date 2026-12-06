// One column of "Why not done yet": identity top edge, a header with the
// column's totals, and its rows -- grouped by reason, or merged by owner.
// Every row is a button that opens the villages behind it.
import { Num } from './parts'
import PushTag from './PushTag'
import {
  columnFigures,
  columnTitle,
  fmtN,
  groupTotal,
  isLate,
  oldestText,
  pushKeys,
  rowAria,
  shownGroups,
} from './statusModel'

export default function ReasonTable({ column, meta, mode, own, onOpen }) {
  const groups = shownGroups(column, mode, own)
  const rows = groups.flatMap((g) => g.rows)
  const pushed = pushKeys(rows)
  const figures = columnFigures(column)
  const vmax = Math.max(1, ...rows.map((r) => r.villages))
  const title = columnTitle(meta, own)

  return (
    <section className="st-col" data-edge={meta.edge} aria-label={title}>
      <header className="st-col-head">
        <h2 className="st-col-title">{title}</h2>
        <span className="st-col-figures">
          <b><Num>{fmtN(figures.villages)}</Num></b> villages ·{' '}
          <b><Num>{fmtN(figures.sites)}</Num></b> sites · {figures.share}
        </span>
      </header>
      <div className="st-grid st-grid-head" aria-hidden="true">
        <span>{mode === 'owner' ? 'Owner · reasons' : 'Reason · owner'}</span>
        <span />
        <span className="st-r">Villages</span>
        <span className="st-r">Sites</span>
        <span className="st-r">Oldest</span>
      </div>
      <div className="st-rows">
        {rows.length === 0 && <p className="st-none">Nothing is waiting here.</p>}
        {groups.map((g) => (
          <div key={g.title} role="group" aria-label={g.title}>
            <div className={`st-group st-ink-${g.tone}`}>
              <span>{g.title}</span>
              <Num>{groupTotal(g)}</Num>
            </div>
            {g.rows.map((r) => (
              <Row key={r.key} row={r} vmax={vmax}
                pushed={pushed.has(r.key)} onOpen={onOpen} />
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}

function Row({ row, vmax, pushed, onOpen }) {
  return (
    <button type="button" className="st-row st-grid" aria-label={rowAria(row, pushed)}
      onClick={() => onOpen(row.drill)}>
      <span className="st-name">
        <span className="st-name-line">
          <span className={`st-name-text${row.persian ? ' rp-fa' : ''}`} dir={row.persian ? 'auto' : undefined}>
            {row.name}
          </span>
          {pushed && <PushTag />}
        </span>
        {row.second && (
          <span className={`st-second${row.late ? ' is-late' : ''}`}>{row.second}</span>
        )}
      </span>
      <span className="st-meter" aria-hidden="true">
        <span className="st-bar st-segs" style={{ transform: `scaleX(${(row.villages / vmax).toFixed(3)})` }}>
          {row.segs.map((s) => (
            <span key={s.tone} className={`st-seg st-fill-${s.tone}`} style={{ flexGrow: s.n }} />
          ))}
        </span>
      </span>
      <Num className="st-v">{fmtN(row.villages)}</Num>
      <Num className="st-s">{fmtN(row.sites)}</Num>
      <Num className={`st-old${isLate(row.oldest_days) ? ' is-late' : ''}`}>
        {oldestText(row.oldest_days)}
      </Num>
    </button>
  )
}
