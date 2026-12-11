// Insights › Daybook (UEP-48): the UEP-43b view, unchanged, as its own page
// with the Design C header. The view keeps its whole state in the URL.
import { useFillPage } from '../../../components/pageMode'
import DaybookTab from './DaybookTab'
import '../shared/rolesPerformance.css'

export default function DaybookPage() {
  useFillPage()
  return (
    <div className="rp">
      <DaybookTab />
    </div>
  )
}
