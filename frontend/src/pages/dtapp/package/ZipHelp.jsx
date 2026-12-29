import { useState } from 'react'
import DetailsDrawer from '../../../components/insights-kit/DetailsDrawer'
import Glyph from '../../../components/insights-kit/Glyph'
import { SITE_ZIP_MAX_MB } from '../../../lib/siteZip'
import { ERRORS, folderOf } from './zipErrors'
import '../../../styles/site-package.css'

const TABS = [['steps', 'Make the ZIP'], ['errors', 'Fix an error']]

function TreeLine({ level, name, note }) {
  return (
    <li className="sp-line" style={{ '--level': level }}>
      <Glyph name="folder" size={18} /><b><bdi>{name}</bdi></b>{note && <span>{note}</span>}
    </li>
  )
}

function Steps({ site }) {
  return (
    <>
      <ol className="sp-steps">
        <li>Make one folder named with the site ID, <b>{site.site_code}</b>.</li>
        <li>Inside it, make a folder <b>ICT</b>. An <b>MTN</b> folder may be there too. UEP leaves it out.</li>
        <li>Inside ICT, make one folder for each target village: <b>village ID_village name</b>.</li>
        <li>Inside each village folder put <b>Log file</b>, <b>KML</b> and <b>Report</b>.</li>
        <li>Put the Excel report in Report, named <b>villageID_villageName</b> or <b>siteID_villageID_villageName</b>.</li>
        <li>Right-click the site folder, then Send to, then Compressed (zipped) folder. A RAR file is accepted too, as one file. No password. Up to {SITE_ZIP_MAX_MB} MB.</li>
      </ol>
      <h3>Folders for {site.site_code}</h3>
      <ul className="sp-tree">
        <TreeLine level={0} name={site.site_code} />
        <TreeLine level={1} name="ICT" />
        {site.villages.map((v) => <TreeLine key={v.id} level={2} name={folderOf(v)} note="Log file, KML, Report" />)}
        <TreeLine level={1} name="MTN" note="optional" />
      </ul>
    </>
  )
}

const Errors = () => (
  <dl className="sp-errors">
    {ERRORS.map(([error, fix]) => <div key={error}><dt><Glyph name="warning" size={18} />{error}</dt><dd>{fix}</dd></div>)}
  </dl>
)

/** The instructions for the ZIP of a site, and what to do for each error. */
export default function ZipHelp({ kind: first, site, onClose }) {
  const [kind, setKind] = useState(first)
  return (
    <DetailsDrawer path={[{ key: 'help', name: 'Help' }]} onStep={onClose} onClose={onClose} summary={`Site ${site.site_code}`}>
      <div className="sp-help">
        <div className="sp-tabs" role="group" aria-label="Help about">{TABS.map(([key, name]) => <button key={key} type="button" aria-pressed={key === kind} onClick={() => setKind(key)}>{name}</button>)}</div>
        {kind === 'errors' ? <Errors /> : <Steps site={site} />}
      </div>
    </DetailsDrawer>
  )
}
