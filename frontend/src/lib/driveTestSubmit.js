import api from '../api/client'

/**
 * Send a drive test for approval: the date, what changed when the site was sent
 * back (UEP-40) and, since UEP-52, one SSV report per village. `reports` is
 * `{ [villageId]: File }`; a site with villages always sends it, and the server
 * refuses a submission that is missing one.
 */
export function submitDriveTest(workItemId, { execution_date: executionDate, comment, reports }) {
  const ids = Object.keys(reports || {})
  if (!ids.length) {
    return api.post(`/work-items/${workItemId}/drive-test`, {
      execution_date: executionDate,
      ...(comment ? { comment } : {}),
    })
  }
  const body = new FormData()
  body.append('execution_date', executionDate)
  if (comment) body.append('comment', comment)
  ids.forEach((id) => {
    body.append('village_ids', id)
    body.append('files', reports[id])
  })
  return api.post(`/work-items/${workItemId}/drive-test/upload`, body)
}
