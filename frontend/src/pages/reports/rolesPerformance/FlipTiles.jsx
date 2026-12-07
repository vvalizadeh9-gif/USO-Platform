// A value as flip tiles: one tile per digit, right-aligned with blank leading
// tiles. A tile remounts, and so flips, only when its character changes. The
// tiles are decoration: the row that holds them carries the spoken value.
import { flipTiles } from './rankingModel'

export default function FlipTiles({ value, previous, width, tone = 'ink', delay = 0 }) {
  const tiles = flipTiles(value, previous, width)
  return (
    <span className="rk-tiles" data-tone={tone} aria-hidden="true">
      {tiles.map((tile, i) => (
        <span key={`${i}:${tile.char}`} className="rk-tile" data-flip={tile.flip ? '' : undefined}
          data-blank={tile.char ? undefined : ''} style={{ '--rk-delay': `${delay + i * 70}ms` }}>
          {tile.char}
        </span>
      ))}
    </span>
  )
}
