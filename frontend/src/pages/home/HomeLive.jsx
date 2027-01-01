import { useEffect, useState } from 'react'

/** Home reads itself every minute; two missed reads are no longer "live". */
const STALE_MS = 150000

/** How old the figures are. Steps of 10 seconds, so the label does not tick. */
// eslint-disable-next-line react-refresh/only-export-components -- tested on its own
export function ageText(ms) {
  const tens = Math.max(0, Math.floor(ms / 10000) * 10)
  let ago = 'just now'
  if (tens >= 60) ago = `${Math.floor(tens / 60)} min ago`
  else if (tens > 0) ago = `${tens} s ago`
  return ms < STALE_MS ? `Live, updated ${ago}` : `Updated ${ago}`
}

/**
 * Says that nobody has to refresh Home, and names a task that just came in.
 * @param {{ readAt: number, news: { text: string } | null }} props
 */
export default function HomeLive({ readAt, news }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(id)
  }, [readAt])
  const age = now - readAt
  const state = news ? ' is-news' : age >= STALE_MS ? ' is-old' : ''
  return (
    <p className={`uh-live${state}`} data-testid="home-live">
      <i aria-hidden="true" />
      <span aria-hidden={news ? 'true' : undefined}>{news ? news.text : ageText(age)}</span>
      <span className="sr-only" role="status">{news?.text}</span>
    </p>
  )
}
