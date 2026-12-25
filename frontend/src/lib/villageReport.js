import api from '../api/client'

/** What a contractor may upload for a village: the regulator's Excel form, or
 * the SSV ZIP that has it (UEP-85). The server's limit is MAX_REPORT_MB. */
export const REPORT_TYPES = ['xlsx', 'zip']
export const REPORT_ACCEPT = '.xlsx,.zip'
export const REPORT_MAX_MB = 50

/** The reason a file cannot be a village's report, or '' when it can. */
export function reportProblem(file) {
  const type = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : ''
  if (!REPORT_TYPES.includes(type)) return `${file.name} is not an Excel (XLSX) or ZIP file`
  if (file.size > REPORT_MAX_MB * 1048576) return `${file.name} is over ${REPORT_MAX_MB} MB`
  return ''
}

/** Files to their villages: all to `village` when it is given, otherwise each to
 * the village whose ID is in its name, or to the only village there is. The
 * longest ID wins, so 12 does not take the file of 1234.
 * @param {{ id: number, code: string }[]} villages @param {File[]} files @param {{ id: number }} [village]
 * @returns {{ matched: [number, File][], lost: File[] }} */
export function matchFiles(villages, files, village) {
  const byCode = villages.filter((v) => v.code).sort((a, b) => String(b.code).length - String(a.code).length)
  const only = villages.length === 1 ? villages[0] : undefined
  const matched = new Map()
  const lost = []
  for (const file of files) {
    const target = village ?? byCode.find((v) => file.name.includes(String(v.code))) ?? only
    if (target) matched.set(target.id, file)
    else lost.push(file)
  }
  return { matched: [...matched], lost }
}

/** Villages without a report that passed: none uploaded, still uploading, failed,
 * or not kept from an earlier round. */
export const missingReports = (villages, reports, kept = []) =>
  villages.filter((v) => (reports[v.id] ? reports[v.id].state !== 'green' : !kept.includes(v.id)))

const pathOf = (workItemId, villageId) => `/work-items/${workItemId}/villages/${villageId}/report`

/** Upload one report; answers with its Resolution 283 result. */
export function sendReport(workItemId, villageId, file, { signal, onProgress }) {
  const body = new FormData()
  body.append('file', file)
  return api.put(pathOf(workItemId, villageId), body, { signal, onUploadProgress: onProgress }).then((r) => r.data)
}

export const removeReport = (workItemId, villageId) => api.delete(pathOf(workItemId, villageId))
