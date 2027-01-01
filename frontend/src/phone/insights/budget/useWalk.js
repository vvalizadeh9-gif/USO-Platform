import { useEffect, useState } from 'react'

/** How long Play stays on a year. */
const YEAR_MS = 1500
const START_MS = 200

/** One year or all of them (null), and Play: every year in turn, then all again. */
export function useWalk(years) {
  const [year, setYear] = useState(null)
  const [play, setPlay] = useState(false)
  useEffect(() => {
    if (!play) return undefined
    const timer = setTimeout(() => {
      const next = year == null ? years[0] : years[years.indexOf(year) + 1]
      if (next == null) setPlay(false)
      setYear(next ?? null)
    }, year == null ? START_MS : YEAR_MS)
    return () => clearTimeout(timer)
  }, [play, year, years])
  return {
    year, play,
    onYear: (y) => { setPlay(false); setYear(y) },
    onPlay: () => { if (!play && year === years.at(-1)) setYear(years[0]); setPlay(!play) },
  }
}
