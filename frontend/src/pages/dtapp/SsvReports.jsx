import Glyph from '../../components/insights-kit/Glyph'
import ReportCheck from '../../components/report-check/ReportCheck'
import { formatBytes } from '../../lib/numbers'
import { Fa } from './cells'
import { useSaveFile } from './useSaveFile'

/** A drive test's reports by village; a report from before they were kept per
 * village stands under its own name. */
function linesOf({ villages = [], reports = [] }) {
  const byVillage = new Map(reports.map((report) => [report.village_id, report]))
  const known = new Set(villages.map((v) => v.id))
  return [
    ...villages.map((village) => ({ key: `v${village.id}`, name: village.name, code: village.code, report: byVillage.get(village.id) })),
    ...reports.filter((report) => !known.has(report.village_id)).map((report) => ({ key: `r${report.id}`, name: report.name, report })),
  ]
}

/** The SSV report of every village, each to open, and all of them in one ZIP. */
export default function SsvReports({ test }) {
  const save = useSaveFile()
  const lines = linesOf(test)
  return (
    <section className="dta-ssv">
      <header>
        <h3>SSV reports</h3>
        {test.reports?.length > 1 && (
          <button type="button" className="wk-link" onClick={() => save(`/drive-tests/${test.drive_test_id}/ssv.zip`, `${test.site_code}-SSV.zip`)}>Download all</button>
        )}
      </header>
      <ul className="dta-reports">
        {lines.map(({ key, name, code, report }) => (
          <li key={key}>
            <span className="dta-doc"><Glyph name="file" /></span>
            <span className="dta-two">
              <b><Fa>{name}</Fa></b>
              <small>{[code && `Village ${code}`, report ? formatBytes(report.size) : 'no report'].filter(Boolean).join(', ')}</small>
            </span>
            {report && (
              <button type="button" className="ik-round" aria-label={`Open the report of ${code ? `village ${code}` : name}`} title="Open the report"
                onClick={() => save(`/drive-tests/evidence/${report.id}/download`, report.name)}><Glyph name="download" /></button>
            )}
            {report?.village_id && <ReportCheck check={report.check} name={code ? `village ${code}` : name} />}
          </li>
        ))}
      </ul>
    </section>
  )
}
