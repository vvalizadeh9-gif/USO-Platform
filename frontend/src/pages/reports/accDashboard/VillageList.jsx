import PagedVillages from '../../../components/insights-kit/VillageList'
import { villageLine } from './model'

/** The villages of a selection, the same rows as its Excel file. */
export default function VillageList({ params, stream }) {
  return <PagedVillages path="/acceptance/dashboard/villages" params={params} describe={(village) => villageLine(village, stream)} />
}
