import { useState } from 'react'
import Glyph from '../../components/insights-kit/Glyph'
import StepPath from '../../components/work-kit/StepPath'
import WorkCard from '../../components/work-kit/WorkCard'
import { Fact, VillageHead } from './AcceptanceBits'
import Journey from './Journey'
import { downloadRecoveryFile } from './api'
import { RECOVERY_STEPS } from './villageModel'
import { shortDay } from './words'

/** What the owner did about a rejected village, for whoever approves it. */
export default function RecoveryCard({ row, authority, onFailed, foot }) {
  const { recovery, rejected } = row
  const [journeyOf, setJourneyOf] = useState(null)
  const download = (file) => downloadRecoveryFile(recovery.event_id, file).catch(() => onFailed('The file could not be downloaded.'))
  return (
    <WorkCard labelledBy="av-recovery" head={<VillageHead id="av-recovery" row={row} />}>
      <div className="wk-body" tabIndex={0} role="region" aria-label="The recovery" key={row.key}>
        <StepPath steps={RECOVERY_STEPS} at={2} />
        <div className="av-fix">
          <b>Recovered by {recovery.by ?? row.owner}, {shortDay(recovery.at)}</b>
          <p dir="auto">{recovery.comment}</p>
          {recovery.files.map((file) => (
            <button key={file.index} type="button" onClick={() => download(file)}><Glyph name="file" size={18} /><bdi>{file.filename}</bdi><Glyph name="download" size={18} /></button>
          ))}
        </div>
        <dl className="av-facts">
          <Fact name="Why rejected">{row.reason}</Fact>
          <Fact name="Owner">{row.owner}</Fact>
          {rejected?.comment && <Fact name={authority + ' said'}><span dir="auto">{rejected.comment}</span></Fact>}
          <Fact name="Technologies">{row.tech}</Fact>
        </dl>
        {journeyOf === row.key
          ? <><h3>Approval journey</h3><Journey villageId={row.village_id} /></>
          : <button type="button" className="wk-link av-journey-link" onClick={() => setJourneyOf(row.key)}>Approval journey</button>}
      </div>
      {foot}
    </WorkCard>
  )
}
