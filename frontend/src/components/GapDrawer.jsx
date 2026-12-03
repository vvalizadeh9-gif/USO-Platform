import { useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { X } from './carbon'
import { AuthorityChip, EmptyState, SegmentedControl } from './ui'
import { useDialogFocus } from './useDialogFocus'
import { formatNumber } from '../lib/numbers'

/**
 * "Who is holding it": a right-side drawer that breaks one figure down by
 * owner.
 *
 * Built for Lifecycle Gaps and kept free of it, so any page with a figure and
 * the owners behind it can use it. The page owns the data and passes it in:
 *
 * * `authority`, `title` -- the header (the chip always names the authority);
 * * `hero` -- { figure, note }: the total (normally an export button), read as
 *   villages, and a line about where it came from;
 * * `lens`, `lensOptions`, `onLens` -- the "Group by" control. Omit
 *   `lensOptions` to hide it (a scoped viewer has only their own row);
 * * `rows` -- [{ name, count, share, attribution, note, sub }], every row,
 *   most pending first; `renderCount(row)` draws a row's count (an export button);
 * * `summary` -- the line over the list;
 * * `empty` -- { title, hint }: shown instead of the list when there is
 *   nothing to list yet;
 * * `loading` -- the list is being re-read (a new lens): dimmed, busy.
 *
 * A dialog, not a panel: it sits over a scrim, fixed to the viewport, so the
 * page behind never moves or reflows when it opens. Focus moves to Close on
 * open, stays inside while open, and returns to whatever opened it. Esc, ✕
 * and a click on the scrim close it.
 */
export default function GapDrawer({
  open,
  onClose,
  authority,
  title,
  hero,
  lens,
  lensOptions,
  onLens,
  rows = [],
  renderCount = (row) => formatNumber(row.count),
  summary,
  empty,
  loading = false,
}) {
  const panelRef = useRef(null)
  const titleId = useId()
  useDialogFocus(open, panelRef, onClose)
  if (!open) return null

  return createPortal(
    <>
      <div className="scrim" data-testid="gap-drawer-scrim" onClick={onClose} />
      <motion.aside
        ref={panelRef}
        className="gap-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-authority={authority.toLowerCase()}
        initial={{ opacity: 0, x: 24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.2 }}
      >
        <header className="gap-drawer-head">
          <div className="gap-drawer-titles">
            <h2 className="gap-drawer-title" id={titleId}>
              <AuthorityChip authority={authority} />
              <span>{title}</span>
            </h2>
          </div>
          <button type="button" className="btn gap-drawer-close" aria-label="Close" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <p className="gap-drawer-total">
          <span className="gap-drawer-figure">{hero.figure}</span>
          villages
        </p>
        {hero.note && <p className="gap-drawer-note">{hero.note}</p>}

        {lensOptions && (
          <SegmentedControl
            label="Group by"
            options={lensOptions}
            value={lens}
            onChange={onLens}
            className="gap-drawer-lenses"
          />
        )}

        {empty ? (
          <div className="gap-drawer-empty">
            <EmptyState title={empty.title} hint={empty.hint} />
          </div>
        ) : (
          <>
            {summary && <p className="gap-drawer-summary">{summary}</p>}
            <div className="gap-drawer-scroll" aria-busy={loading} data-loading={loading || undefined}>
              <table className="gap-drawer-table">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col" className="num">Pending</th>
                    <th scope="col" className="num">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <Row key={`${row.attribution}:${row.name}`} row={row} renderCount={renderCount} />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </motion.aside>
    </>,
    document.body
  )
}

function Row({ row, renderCount }) {
  const owned = row.attribution === 'owned'
  return (
    <tr className={owned ? undefined : 'is-unowned'}>
      <th scope="row" className="gap-drawer-name">
        <span className={owned ? 'text-farsi' : undefined} dir={owned ? 'auto' : undefined} title={row.note}>
          {row.name}
        </span>
        {row.sub && <span className="gap-drawer-sub">{row.sub}</span>}
        {!owned && row.note && <span className="gap-drawer-sub">{row.note}</span>}
      </th>
      <td className="num">{renderCount(row)}</td>
      <td className="num gap-drawer-share">
        <span className="gap-drawer-share-cell">
          <span className="gap-drawer-bar" aria-hidden="true">
            <i style={{ width: `${row.share ?? 0}%` }} />
          </span>
          <span className="gap-drawer-share-value">
            {row.share == null ? '—' : `${row.share.toFixed(1)}%`}
          </span>
        </span>
      </td>
    </tr>
  )
}
