import { useEffect, useState } from 'react'
import { formatNumber } from '../../lib/numbers'

const DIGITS = [...'0123456789']

/**
 * A figure whose digits roll to their new place when it changes (UEP-127).
 * `rollIn` also rolls them from zero on the first show. The figure itself is
 * text for screen readers; the wheels are drawn by styles/home.css and hold no
 * text. Reduced motion: the digits stand in their new place at once.
 *
 * @param {{ value: number, testId?: string, rollIn?: boolean }} props
 */
export default function RollingNumber({ value, testId, rollIn = false }) {
  const [settled, setSettled] = useState(!rollIn)
  useEffect(() => {
    if (settled) return undefined
    // One drawn frame at zero, or there is nothing to roll from.
    const id = setTimeout(() => setSettled(true), 30)
    return () => clearTimeout(id)
  }, [settled])
  const text = formatNumber(value)
  return (
    <b className="uh-roll">
      <span className="sr-only" data-testid={testId}>{text}</span>
      <span aria-hidden="true">
        {[...text].map((char, i) => {
          // Counted from the right, so 99 to 100 keeps the wheels it has.
          const key = text.length - i
          if (!/\d/.test(char)) return <i key={key} data-char={char} />
          return (
            <span key={key} className="uh-wheel" data-char={char}>
              <span style={{ transform: `translateY(${settled ? char * -10 : 0}%)` }}>
                {DIGITS.map((d) => <i key={d} data-char={d} />)}
              </span>
            </span>
          )
        })}
      </span>
    </b>
  )
}
