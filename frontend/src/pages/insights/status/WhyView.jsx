import { useCallback, useEffect, useRef, useState } from 'react'
import AgeColumns from '../../../components/insights-kit/AgeColumns'
import Glyph from '../../../components/insights-kit/Glyph'
import InsightsCard, { Legend, RoundButton } from '../../../components/insights-kit/InsightsCard'
import RankedLines from '../../../components/insights-kit/RankedLines'
import { fmtCount } from '../../../components/insights-kit/format'
import { STOPS, amount, legendOf, reasonsOf, unitWord, waitingOf, wordsOf } from './model'

/** Esc shows every reason again; not from a list or the panel, which close
 * themselves. */
function useEscape(active, onEscape) {
  useEffect(() => {
    if (!active) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !e.target.closest?.('[role="dialog"], [role="listbox"], [role="combobox"]')) onEscape()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [active, onEscape])
}

/** Why not done: one card per stop, its reasons and how long they have waited. */
export default function WhyView({ columns, own, onOpen }) {
  return (
    <div className="st-stops">
      {STOPS.map((stop) => <StopCard key={stop.key} stop={stop} column={columns[stop.key]} own={own} onOpen={onOpen} />)}
    </div>
  )
}

function StopCard({ stop, column, own, onOpen }) {
  const [picked, setPicked] = useState(null)
  const clear = useCallback(() => setPicked(null), [])
  const openRef = useRef(null)
  const { unit } = stop
  const total = column.pending[unit]
  const lines = reasonsOf(column, unit)
  const line = lines.find((l) => l.key === picked) ?? null
  useEscape(line != null, clear)

  const name = line ? `${stop.short}: ${line.name}` : stop.title
  const open = () => onOpen({
    name, base: [{ key: 'col', value: stop.key }, ...(line?.reasons ?? []).map((value) => ({ key: 'reason', value }))],
  })
  const unpick = () => {
    clear()
    openRef.current?.focus() // the chip that had it is gone
  }
  return (
    <InsightsCard area={own && stop.key === 'dt' ? 'stop is-wide-names' : 'stop'} title={stop.title} sub={amount(total, unit)}
      tools={total > 0 && <RoundButton ref={openRef} glyph="arrow" label={`See who holds ${line ? name : `the ${fmtCount(total)} ${unitWord(total, unit)}`}`} onClick={open} />}>
      {total > 0
        ? <Reasons lines={lines} line={line} words={wordsOf(stop, own)} onPick={(key) => setPicked(key === picked ? null : key)} onUnpick={unpick} />
        : <p className="st-none"><Glyph name="tick" size={28} /><b>Nothing is waiting here</b></p>}
    </InsightsCard>
  )
}

function Reasons({ lines, line, words, onPick, onUnpick }) {
  const { bands, noDate } = waitingOf(line ? [line] : lines, words)
  return (
    <>
      <RankedLines lines={lines} selected={line?.key ?? null} onSelect={onPick} />
      <h3>
        <span>Waiting time</span>
        {noDate > 0 && <small>{fmtCount(noDate)} with no date</small>}
      </h3>
      <AgeColumns bands={bands} />
      {line ? (
        <p className="ik-legend">
          <button type="button" className="ik-chip" aria-label={`${line.name}, show every reason again`} onClick={onUnpick}>
            <span>{line.name}</span><Glyph name="close" size={14} />
          </button>
        </p>
      ) : <Legend items={legendOf(words, (state) => lines.some((l) => l.ages[state]))} />}
    </>
  )
}
