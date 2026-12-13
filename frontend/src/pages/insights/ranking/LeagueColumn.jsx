// One league: a group's header, total box and its rows. Rows sit at their rank
// with `transform: translateY` and slide when it changes.
import FlipTiles from './FlipTiles'
import { moveText, moveTone, rowLabel, totalText, valueHead } from './rankingModel'

const ROW = 38 // a 36px row and a 2px gap (UEP-50)

function Row({ row, previous, width, rankWidth, ctx, onOpen }) {
  const delay = (row.rank - 1) * 55
  return (
    <button type="button" className="rk-row" data-zone={row.zone} aria-label={rowLabel(row, ctx)}
      style={{ transform: `translateY(${(row.rank - 1) * ROW}px)`, '--rk-cols': `${width * 23}px` }}
      onClick={() => onOpen(row)}>
      <FlipTiles value={row.rank} previous={previous?.rank} width={rankWidth} tone={row.zone} delay={delay} />
      <span className="rk-avatar" data-zone={row.zone} aria-hidden="true">{row.initial}</span>
      <span className="rk-name" dir="auto">{row.name}</span>
      <FlipTiles value={row.value} previous={previous?.value} width={width} delay={delay + 140} />
      <span className="rk-move" data-tone={moveTone(row.move)} aria-hidden="true">{moveText(row.move)}</span>
    </button>
  )
}

export default function LeagueColumn({ group, previous, width, ctx, playing, step, steps, onOpen }) {
  const status = `${playing ? 'Live' : 'Paused'} · ${steps[step]?.label ?? ''}`
  return (
    <section className="rk-col" aria-label={group.label}>
      <header className="rk-col-head">
        <h2>{group.label}</h2>
        <span className="rk-live" data-playing={playing ? '' : undefined}>
          <span className="rk-dot" aria-hidden="true" />
          <span className={/[؀-ۿ]/.test(status) ? 'rp-fa' : undefined}>{status}</span>
        </span>
      </header>
      <div className="rk-total">{totalText(group.total, ctx)}</div>
      <div className="rk-cols-head" style={{ '--rk-cols': `${width * 23}px` }}>
        <span>Rank</span><span /><span>Name</span><span>{valueHead(ctx)}</span><span>Move</span>
      </div>
      <div className="rk-list">
        <div className="rk-rows" style={{ height: group.rows.length * ROW }}>
          {group.rows.map((row) => (
            <Row key={row.id} row={row} previous={previous?.rows.find((r) => r.id === row.id)}
              width={width} rankWidth={2} ctx={ctx} onOpen={(r) => onOpen(group, r)} />
          ))}
        </div>
      </div>
    </section>
  )
}
