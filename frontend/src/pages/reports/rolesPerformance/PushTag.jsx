// "Push": the two rows in a column with the most villages x the longest wait.
// Black on white text so it reads as an instruction, not as a status colour.
export const PUSH_HINT = 'Most villages × longest wait in this column'

export default function PushTag() {
  return (
    <span className="st-push" title={PUSH_HINT}>
      Push
    </span>
  )
}
