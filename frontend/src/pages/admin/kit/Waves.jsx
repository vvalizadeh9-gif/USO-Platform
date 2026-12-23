// The living band (UEP-84). Each corner sends out rings without end: their
// sizes grow by one factor, so growing the picture by that factor ends where
// it began. Only two layers move, and the graphics card moves them.
const GROW = 1.3
const RINGS = Array.from({ length: 13 }, (_, i) => 60 * GROW ** i)
const CORNERS = [{ side: 'is-near', cx: 0, cy: 0 }, { side: 'is-far', cx: 1200, cy: 700 }]

export default function Waves() {
  return (
    <div className="adm-waves" aria-hidden="true">
      {CORNERS.map(({ side, cx, cy }) => (
        <svg key={side} className={side} viewBox="0 0 1200 700" preserveAspectRatio="none">
          {RINGS.map((r) => <circle key={r} cx={cx} cy={cy} r={r} strokeWidth={r / 330} />)}
        </svg>
      ))}
    </div>
  )
}
