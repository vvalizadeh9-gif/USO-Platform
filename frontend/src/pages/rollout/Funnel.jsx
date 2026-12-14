// The rollout funnel (UEP-55 §3): SVG drawn at the card's width, redrawn on resize.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Count from './Count'
import { reducedMotion } from '../../lib/motionPreference'
import { STEP_LINK, layout, passText, stepLabel, tipLines } from './rolloutModel'
import { formatNumber } from '../../lib/numbers'

const SITE_STEPS = new Set(['assigned', 'on_air', 'dt_done'])

export default function Funnel({ funnel }) {
  const box = useRef(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [tip, setTip] = useState(null)

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(([entry]) => setSize({ w: entry.contentRect.width, h: entry.contentRect.height }))
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [])

  const { steps, bottleneck } = funnel
  const total = steps[0].villages
  const { bars, ribbons } = useMemo(() => (size.w ? layout(steps, size.w, size.h) : { bars: [], ribbons: [] }), [steps, size])
  const worst = bars.find((b) => b.step.key === bottleneck)
  const move = (event, step) => {
    const rect = box.current.getBoundingClientRect()
    setTip({ step, x: event.clientX - rect.left, y: event.clientY - rect.top })
  }

  return (
    <div className="rt-funnel" ref={box}>
      <svg viewBox={`0 0 ${size.w} ${size.h}`} role="group" aria-label="Funnel of villages from assigned to fully accepted">
        <defs>
          <linearGradient id="rt-gold" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" className="rt-gold-0" /><stop offset=".55" className="rt-gold-1" /><stop offset="1" className="rt-gold-2" />
          </linearGradient>
        </defs>
        {ribbons.map((r, i) => (
          <path key={r.key} d={r.d} className="rt-rib" fillOpacity={r.opacity} style={{ '--j': i }} />
        ))}
        {!reducedMotion() && ribbons.map((r, i) => [0, 4.5].map((lag) => (
          <path key={`${r.key}${lag}`} d="M-3,-4L1.5,0L-3,4" className="rt-chev">
            <animateMotion dur="9s" begin={`${-(lag + i * 0.9)}s`} repeatCount="indefinite" rotate="auto" path={r.path} />
          </path>
        )))}
        {bars.map((b, j) => (
          <Link
            key={b.step.key}
            to={STEP_LINK[b.step.key]}
            aria-label={stepLabel(b.step, total)}
            onMouseMove={(e) => move(e, b.step)}
            onMouseLeave={() => setTip(null)}
            onFocus={() => setTip({ step: b.step, x: b.x, y: b.top })}
            onBlur={() => setTip(null)}
          >
            <rect className={`rt-bar${b.step.key === 'both_approved' ? ' is-goal' : ''}`} style={{ '--j': j }}
              x={b.x - b.width / 2} y={b.top} width={b.width} height={b.h} rx="10" />
            {b.step.key === bottleneck && (
              <rect className="rt-ping" x={b.x - b.width / 2} y={b.top} width={b.width} height={b.h} rx="10" />
            )}
            <Labels bar={b} index={j} />
          </Link>
        ))}
        {worst && <Chip bar={worst} />}
      </svg>
      {tip && (
        <div className="rt-tip" role="tooltip" style={{ left: tip.x, top: tip.y, transform: `translate(${tip.x > size.w / 2 ? 'calc(-100% - 12px)' : '12px'}, 12px)` }}>
          <b>{tip.step.label}</b>
          {tipLines(tip.step, total).map((line) => <span key={line}>{line}</span>)}
        </div>
      )}
    </div>
  )
}

function Labels({ bar, index }) {
  const { step, x, parallel, labelTop } = bar
  const pass = passText(step)
  const sites = SITE_STEPS.has(step.key)
  const y = (plain, par) => (parallel ? labelTop + par : plain)
  return (
    <g className="rt-lab" style={{ '--j': index }}>
      <text className="rt-nm" x={x} y={y(18, 14)} textAnchor="middle">{step.label}</text>
      <text className="rt-vv" x={x} y={y(44, 40)} textAnchor="middle"><Count value={step.villages} /></text>
      {sites && <text className="rt-st" x={x} y={68} textAnchor="middle">{formatNumber(step.sites)} sites</text>}
      {pass && <text className="rt-sb" x={x} y={y(sites ? 88 : 68, 62)} textAnchor="middle">{pass}</text>}
    </g>
  )
}

function Chip({ bar }) {
  const width = 'Bottleneck'.length * 7.4 + 36
  const y = bar.cy + bar.h / 2 + 22
  return (
    <g className="rt-lab rt-chip" style={{ '--j': 5 }}>
      <rect x={bar.x - width / 2} y={y - 14} width={width} height="28" rx="14" />
      <circle cx={bar.x - width / 2 + 16} cy={y} r="4" />
      <text x={bar.x + 8} y={y + 5} textAnchor="middle">Bottleneck</text>
    </g>
  )
}
