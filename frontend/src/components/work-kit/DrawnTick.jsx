import '../../styles/work-toast.css'

/** A tick that draws itself once. Decorative: the message is beside it. */
export default function DrawnTick({ size = 22 }) {
  return (
    <svg className="wk-tick" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}
