// Insights › Ranking (UEP-48): the UEP-44 league, unchanged, as its own page
// with the Design C header.
import { useFillPage } from '../../../components/pageMode'
import RankingTab from './RankingTab'
import '../shared/rolesPerformance.css'

export default function RankingPage() {
  useFillPage()
  return (
    <div className="rp">
      <RankingTab />
    </div>
  )
}
