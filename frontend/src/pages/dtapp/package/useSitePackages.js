import { useCallback, useEffect, useRef, useState } from 'react'
import { detailMessage } from '../../../lib/apiError'
import { PART_BYTES, checkZip, partCount, sendPart, zipProblem } from '../../../lib/siteZip'

const ACTIVE = ['sending', 'checking', 'stopped']
/** No answer, or a server that is busy or gone: the same parts can be sent on. */
const canContinue = (err) => !err?.response || [408, 429, 502, 503, 504].includes(err.response.status)

const villageReport = (found) => (found.error
  ? { state: 'refused', error: found.error }
  : { state: found.check.status, check: found.check })

/** Sends the parts that are not there yet, then asks for the check. `job.parts` grows as they land. */
async function deliver(id, job, show) {
  const { file, parts, control } = job
  const total = partCount(file)
  for (let n = parts.length; n < total; n += 1) {
    const before = n * PART_BYTES
    const onProgress = (loaded) => show({ state: 'sending', at: Math.min(1, (before + loaded) / file.size) })
    onProgress(0)
    parts.push(await sendPart(id, file, n, { signal: control.signal, onProgress }))
  }
  show({ state: 'checking', at: 1 })
  const found = await checkZip(id, parts, { signal: control.signal })
  show({ state: 'done', villages: Object.fromEntries(found.map((v) => [v.village_id, villageReport(v)])) })
}

/**
 * The ZIP of each site on a page. It belongs to its site, so choosing another
 * site does not stop an upload; leaving does.
 * A pack is { name, size, at, run, state: 'sending'|'checking'|'stopped'|'refused'|'done', villages?, error? }.
 */
export function useSitePackages() {
  const [packs, setPacks] = useState({})
  const jobs = useRef(new Map())
  const runs = useRef(0)

  useEffect(() => {
    const open = jobs.current
    return () => open.forEach((job) => job.control.abort())
  }, [])

  const run = useCallback(async (id, job) => {
    const about = { name: job.file.name, size: job.file.size, run: job.run }
    const show = (more) => {
      if (!job.control.signal.aborted) setPacks((old) => ({ ...old, [id]: { at: old[id]?.at ?? 0, ...about, ...more } }))
    }
    try {
      await deliver(id, job, show)
    } catch (err) {
      if (canContinue(err)) show({ state: 'stopped' })
      else show({ state: 'refused', error: detailMessage(err, 'The ZIP was not accepted') })
    }
  }, [])

  const drop = useCallback((id) => {
    jobs.current.get(id)?.control.abort()
    jobs.current.delete(id)
    setPacks(({ [id]: _gone, ...rest }) => rest)
  }, [])

  const add = useCallback((id, file) => {
    drop(id)
    const error = zipProblem(file)
    const job = { file, parts: [], control: new AbortController(), run: ++runs.current }
    if (error) {
      setPacks((old) => ({ ...old, [id]: { name: file.name, size: file.size, at: 0, run: job.run, state: 'refused', error } }))
      return
    }
    jobs.current.set(id, job)
    run(id, job)
  }, [drop, run])

  /** On from the first part that did not arrive. */
  const resume = useCallback((id) => {
    const job = jobs.current.get(id)
    if (job) run(id, job)
  }, [run])

  return {
    of: (id) => packs[id] ?? null,
    add,
    resume,
    remove: drop,
    forget: drop,
    busy: Object.values(packs).some((pack) => ACTIVE.includes(pack.state)),
  }
}

/** Village id -> its report: what this ZIP gave, else what the server holds. */
export function reportsOf(site, pack) {
  if (!pack) return Object.fromEntries((site.ssv_ready ?? []).map((r) => [r.village_id, { state: 'green', name: r.name, size: r.size, check: r.check }]))
  if (pack.state !== 'done') return {}
  return Object.fromEntries(site.villages.flatMap((v) => (pack.villages[v.id] ? [[v.id, { ...pack.villages[v.id], name: pack.name, size: pack.size }]] : [])))
}
