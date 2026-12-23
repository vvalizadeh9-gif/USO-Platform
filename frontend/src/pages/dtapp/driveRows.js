/** Rows of <uep-village-drive> from what the pages know of a site. */
const rowOf = (village) => ({ id: village.id, name: village.name || `Village ${village.code}`, note: village.code ? String(village.code) : undefined })

/** The contractor's: what is uploaded now, passed already or kept from the last round. */
export const rowsToSend = (villages, reports, kept) => villages.map((village) => {
  const report = reports[village.id]
  if (!report) return { ...rowOf(village), state: kept.includes(village.id) ? 'kept' : 'none' }
  const { name: file, ...rest } = report
  return { ...rowOf(village), ...rest, file }
})

/** One that was sent: each village with its report and its result. */
export const rowsSent = (villages, reports = []) => villages.map((village) => {
  const report = reports.find((r) => r.village_id === village.id)
  if (!report) return { ...rowOf(village), state: 'none' }
  return { ...rowOf(village), state: 'done', file: report.name, size: report.size, check: report.check ?? null, canOpen: true }
})
