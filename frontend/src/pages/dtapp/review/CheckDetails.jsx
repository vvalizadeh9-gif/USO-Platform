import DetailsDrawer from '../../../components/insights-kit/DetailsDrawer'
import { checkFacts } from './reportSummary'

/** The record of the check, village by village. */
export default function CheckDetails({ siteCode, rows, onClose }) {
  return (
    <DetailsDrawer path={[{ key: 'check', name: 'Check details' }]} onStep={onClose} onClose={onClose} summary={`Site ${siteCode}`}>
      <div className="sp-help">
        {rows.map((row) => (
          <section key={row.id} className="sp-record">
            <h3><bdi>{row.name}</bdi></h3>
            {row.check?.warnings.map((text) => <p key={text}>{text}</p>)}
            <dl>{checkFacts(row).map(([label, value]) => <div key={label}><dt>{label}</dt><dd><bdi>{value}</bdi></dd></div>)}</dl>
            {!row.check && <p>Not checked. It was sent before UEP checked Resolution 283.</p>}
          </section>
        ))}
      </div>
    </DetailsDrawer>
  )
}
