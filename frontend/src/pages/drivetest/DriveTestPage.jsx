import DtDashboard from './dashboard/DtDashboard'

/** `/reports/drive-test`: the Drive test dashboard (UEP-45). It is the only
 * view since UEP-51; the old Breakdowns and Contractors tabs are gone. */
export default function DriveTestPage() {
  return <DtDashboard />
}
