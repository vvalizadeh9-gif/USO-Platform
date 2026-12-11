// Play / Pause / Replay, and one button per step. Clicking a step jumps to it
// and pauses. Steps are weeks (W1...) or Shamsi months set in Vazirmatn.
import Icon from '../../../components/Icon'
import { isPersianLabel, stepTitle } from './rankingModel'

export default function PlaybackControls({ steps, step, playing, onToggle, onJump }) {
  const label = playing ? 'Pause' : step >= steps.length - 1 ? 'Replay' : 'Play'
  const icon = playing ? 'pause--filled' : step >= steps.length - 1 ? 'restart' : 'play--filled'
  return (
    <>
      <button type="button" className="rk-play" onClick={onToggle}>
        <Icon name={icon} size={16} />
        {label}
      </button>
      <div className="rk-seg rk-steps" role="group" aria-label="Step">
        {steps.map((s, i) => (
          <button key={s.start} type="button" aria-pressed={i === step} title={stepTitle(s)}
            className={isPersianLabel(s.label) ? 'rp-fa' : undefined} onClick={() => onJump(i)}>
            {s.label}
          </button>
        ))}
      </div>
    </>
  )
}
