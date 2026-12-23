import Glyph from '../../../components/insights-kit/Glyph'

/** What a file brings, before anything is saved: `facts` are `[number, words]`. */
export default function Review({ title, file, facts, warnings = [], children, acts }) {
  return (
    <div className="adm-slide adm-review">
      <h2>{title}</h2>
      <p>{file.name}</p>
      <dl>{facts.map(([n, words]) => <div key={words}><dd>{n.toLocaleString('en-US')}</dd><dt>{words}</dt></div>)}</dl>
      {warnings.map((words) => <p key={words} className="adm-warn"><Glyph name="warning" size={20} />{words}</p>)}
      {children}
      <div className="adm-acts">{acts}</div>
    </div>
  )
}
