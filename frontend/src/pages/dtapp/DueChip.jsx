import { Chip } from './cells'
import { SOON_DAYS, daysLeft } from './driveTestDue'
import { plural } from './words'

/** The days left for a drive test: red when late, amber when due soon. */
export function DueChip({ row }) {
  const left = daysLeft(row)
  if (left === null) return null
  if (left < 0) return <Chip tone="bad">{plural(-left, 'day')} late</Chip>
  if (left <= SOON_DAYS) return <Chip tone="soon">{left ? `${plural(left, 'day')} left` : 'Due today'}</Chip>
  return <span className="dta-quiet">{plural(left, 'day')} left</span>
}
