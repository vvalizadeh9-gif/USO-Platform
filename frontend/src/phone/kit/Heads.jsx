import Symbol from './Symbol'

export function RoundButton({ line, label, onClick, hasMark = false, ...rest }) {
  return (
    <button type="button" className="pn-round" aria-label={label} onClick={onClick} {...rest}>
      <Symbol name={line} />{hasMark && <em />}
    </button>
  )
}

/** The one thing an iPhone and an Android phone draw differently in a head. */
export function BackButton({ onClick }) {
  return (
    <button type="button" className="pn-round pn-back" onClick={onClick} aria-label="Back">
      <span className="pn-ios"><Symbol name="left" /></span><span className="pn-android"><Symbol name="back" /></span>
    </button>
  )
}

/** The head of a list, a site or the details of a number.
 * @param {{ title: string, onBack?: () => void, children?: React.ReactNode }} props children: its buttons */
export function BarHead({ title, onBack, children }) {
  return (
    <header className="pn-bar">
      {onBack && <BackButton onClick={onBack} />}
      <h1 dir="auto">{title}</h1>
      {children}
    </header>
  )
}

/** The yellow head of Explorer, Insights and a report. `pages` are the tabs of a report. */
export function BandHead({ title, onBack, buttons, children, isReport = false }) {
  return (
    <header className={`pn-hero is-low${isReport ? ' is-report' : ''}`}>
      <div>{onBack && <BackButton onClick={onBack} />}<h1>{title}</h1>{buttons}</div>
      {children}
    </header>
  )
}
