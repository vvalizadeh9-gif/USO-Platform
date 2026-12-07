// Approvals: which technology, and approved or what is remaining.
import { SHOWS, TECHS } from './rankingModel'

function Switch({ label, options, value, onChange }) {
  return (
    <>
      <span className="rk-strip-label">{label}</span>
      <div className="rk-seg" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o.key} type="button" aria-pressed={value === o.key} onClick={() => onChange(o.key)}>
            {o.label}
          </button>
        ))}
      </div>
    </>
  )
}

export default function ApprovalsSlicer({ tech, show, onTech, onShow }) {
  return (
    <div className="rk-strip">
      <Switch label="Technology" options={TECHS} value={tech} onChange={onTech} />
      <span className="rk-gap" />
      <Switch label="Show" options={SHOWS} value={show} onChange={onShow} />
    </div>
  )
}
