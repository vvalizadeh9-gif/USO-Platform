import PagedVillages from '../../../components/insights-kit/VillageList'

function verdict(village, stream) {
  if (stream !== 'village') return village[`${stream}_reason`] ?? village[`${stream}_status`]
  return `ICT ${village.ict_status.toLowerCase()} · CRA ${village.cra_status.toLowerCase()}`
}

/** The villages of a selection, the same rows as its Excel file. */
export default function VillageList({ params, stream }) {
  const describe = (village) => ({
    code: village.village_code, site: village.site_code, days: village.days_waiting, note: verdict(village, stream),
  })
  return <PagedVillages path="/acceptance/dashboard/villages" params={params} describe={describe} />
}
