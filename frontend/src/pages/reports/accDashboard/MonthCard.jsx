import MonthSteps from '../../../components/insights-kit/MonthCard'
import { stepsOf } from './model'

/** One month as steps: at the start + tested − accepted = now. Accepted opens
 * that month's villages. */
export default function MonthCard({ month, stream, unit, basket, onOpenAccepted, ...rest }) {
  const steps = month.future ? [] : stepsOf(month, { stream, basket }).map((step) => (
    step.key === 'accepted' && !month.all && month.done > 0 ? { ...step, title: `Show these ${unit}`, onOpen: onOpenAccepted } : step
  ))
  return (
    <MonthSteps month={month} steps={steps} sub={`${unit === 'villages' ? 'Villages' : 'Sites'} remaining`}
      planned={stream === 'village' ? 'acceptances' : 'approvals'} {...rest} />
  )
}
