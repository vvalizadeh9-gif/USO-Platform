import api from '../api/client'

/**
 * Send a drive test for approval: the date is all it takes (UEP-34). The
 * server also accepts report files on its upload route, which no screen uses.
 */
export function submitDriveTest(workItemId, { execution_date: executionDate }) {
  return api.post(`/work-items/${workItemId}/drive-test`, { execution_date: executionDate })
}
