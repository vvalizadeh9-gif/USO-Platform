import { useCallback, useEffect, useRef, useState } from 'react'
import { detailMessage } from '../../lib/apiError'
import { removeReport, reportProblem, sendReport } from '../../lib/villageReport'

const NOT_UPLOADED = 'The upload stopped. Check your connection, then try again.'
const TOO_LARGE = 'The server did not accept a file this large. Tell your UEP administrator.'
const ACTIVE = ['waiting', 'sending', 'checking']

/** @typedef {{ state: 'waiting' | 'sending' | 'checking' | 'green' | 'red' | 'refused', name: string, size: number,
 *   run?: number, sent?: number, secondsLeft?: number, check?: object, error?: string }} Report */

const fromServer = (ready = []) => Object.fromEntries(ready.map((r) => [r.village_id, { state: 'green', name: r.name, size: r.size, check: r.check }]))
const present = (reports) => Object.fromEntries(Object.entries(reports).filter(([, report]) => report))

/**
 * The reports of the drive tests on a page (UEP-85): each is uploaded as soon as
 * it is chosen, one after the other, and checked by the server. They belong to
 * their site, so choosing another site does not stop an upload; leaving does.
 */
export function useReportUploads() {
  const [sites, setSites] = useState({})
  const queue = useRef(Promise.resolve())
  const uploads = useRef(new Map())
  const runs = useRef(0)
  const files = useRef(new Map())

  useEffect(() => {
    const open = uploads.current
    return () => open.forEach((upload) => upload.abort())
  }, [])

  const put = useCallback((siteId, villageId, report) => {
    setSites((old) => ({ ...old, [siteId]: { ...old[siteId], [villageId]: report } }))
  }, [])

  const upload = useCallback(async (siteId, villageId, file, control, run) => {
    if (control.signal.aborted) return
    const about = { name: file.name, size: file.size, run }
    const show = (more) => { if (!control.signal.aborted) put(siteId, villageId, { ...about, ...more }) }
    show({ state: 'sending', sent: 0 })
    try {
      const check = await sendReport(siteId, villageId, file, {
        signal: control.signal,
        // The body is a little larger than the file: the last bytes are the form's.
        onProgress: ({ loaded, total, estimated }) => show(loaded >= total ? { state: 'checking' } : { state: 'sending', sent: Math.min(loaded, file.size), secondsLeft: estimated }),
      })
      show({ state: check.status, check })
    } catch (err) {
      show({ state: 'refused', error: err?.response?.status === 413 ? TOO_LARGE : detailMessage(err, NOT_UPLOADED), canRetry: !err?.response })
    }
  }, [put])

  const add = useCallback((siteId, villageId, file) => {
    uploads.current.get(villageId)?.abort()
    const error = reportProblem(file)
    const run = ++runs.current
    if (error) {
      put(siteId, villageId, { state: 'refused', name: file.name, size: file.size, run, error })
      return
    }
    const control = new AbortController()
    uploads.current.set(villageId, control)
    files.current.set(villageId, file)
    put(siteId, villageId, { state: 'waiting', name: file.name, size: file.size, run })
    queue.current = queue.current.then(() => upload(siteId, villageId, file, control, run))
  }, [put, upload])

  /** The same file again, after the connection was lost. */
  const retry = useCallback((siteId, villageId) => {
    const file = files.current.get(villageId)
    if (file) add(siteId, villageId, file)
  }, [add])

  /** Stops the upload, or takes the file back from the server. */
  const remove = useCallback(async (siteId, villageId, report) => {
    uploads.current.get(villageId)?.abort()
    put(siteId, villageId, null)
    // A stopped upload may have arrived already, so it is taken back as well.
    if (!['green', 'checking', 'sending'].includes(report.state)) return
    try {
      await removeReport(siteId, villageId)
    } catch {
      if (report.state === 'green') put(siteId, villageId, report)
    }
  }, [put])

  return {
    add,
    remove,
    retry,
    /** @returns {Record<number, Report>} village id -> its report */
    of: (siteId, ready) => present({ ...fromServer(ready), ...sites[siteId] }),
    forget: useCallback((siteId) => setSites(({ [siteId]: _sent, ...rest }) => rest), []),
    busy: Object.values(sites).some((site) => Object.values(site).some((report) => ACTIVE.includes(report?.state))),
  }
}
