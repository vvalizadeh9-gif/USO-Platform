import api from '../api/client'

/**
 * Send a drive test for approval: its date and, when the site was sent back,
 * what changed (UEP-40). The villages' reports are on the server by then
 * (lib/villageReport), which refuses a drive test that misses one.
 */
export function submitDriveTest(workItemId, { execution_date: executionDate, comment }) {
  return api.post(`/work-items/${workItemId}/drive-test`, {
    execution_date: executionDate,
    ...(comment ? { comment } : {}),
  })
}
