// The files a correction brings: each one is checked here, then on the server,
// and held there until the save names it. All of them are one list of the
// draft; `slot` says where a file belongs: a letter ('ict', 'cra') or the SSV
// report of a village ('report:12').
import { useCallback, useEffect, useRef } from 'react'
import { MAX_FILES, PROOF_RULE, canPreview, fileError } from '../../../lib/letterFiles'
import { REPORT_MAX_MB, REPORT_TYPES } from '../../../lib/villageReport'
import { uploadCorrectionFile } from '../api'

export const LETTER_RULE = PROOF_RULE
const REPORT_RULE = { exts: REPORT_TYPES, names: 'XLSX or ZIP' }
export const reportSlot = (villageId) => `report:${villageId}`
const isReport = (slot) => slot.startsWith('report:')

let seq = 0
const release = (card) => { if (card.url) URL.revokeObjectURL?.(card.url) }
const askFor = ({ slot, file }) => (isReport(slot) ? { file, kind: 'report', village: slot.split(':')[1] } : { file, kind: 'letter' })

/** The card of a picked file, with why it cannot be used if so. */
function cardOf(slot, file, full) {
  const wrong = isReport(slot) ? fileError(file, REPORT_RULE, REPORT_MAX_MB) : fileError(file, LETTER_RULE)
  const error = wrong ?? (full ? `A letter takes up to ${MAX_FILES} files.` : null)
  const url = !error && canPreview(file.name) ? URL.createObjectURL?.(file) : undefined
  return { key: `n${(seq += 1)}`, slot, name: file.name, file, url, percent: 0, status: error ? 'error' : 'uploading', error }
}

/**
 * @param {object[]} cards the draft's files
 * @param {(change: (cards: object[]) => object[]) => void} setCards
 */
export default function useUploads(cards, setCards) {
  const latest = useRef(cards)
  latest.current = cards
  useEffect(() => () => latest.current.forEach(release), [])

  const patch = useCallback((key, change) => setCards((all) => all.map((c) => (c.key === key ? { ...c, ...change } : c))), [setCards])
  const send = useCallback((card) => {
    uploadCorrectionFile(askFor(card), (percent) => patch(card.key, { percent }))
      .then((held) => patch(card.key, { status: 'ready', percent: 100, token: held.token }))
      .catch((e) => patch(card.key, { status: 'error', canRetry: !e?.response, error: e?.response?.data?.detail?.message ?? 'The upload stopped.' }))
  }, [patch])

  /** `room`: how many files the slot still takes. A report takes the place of
   * the one picked before it. */
  const add = useCallback((slot, files, room = Infinity) => {
    const next = files.map((file, i) => cardOf(slot, file, i >= room))
    setCards((all) => [...(isReport(slot) ? all.filter((c) => c.slot !== slot) : all), ...next])
    next.filter((c) => c.status === 'uploading').forEach(send)
  }, [setCards, send])

  const drop = useCallback((key) => {
    latest.current.filter((c) => c.key === key).forEach(release)
    setCards((all) => all.filter((c) => c.key !== key))
  }, [setCards])

  const retry = useCallback((key) => {
    patch(key, { status: 'uploading', error: null, percent: 0 })
    send(latest.current.find((c) => c.key === key))
  }, [patch, send])

  return { add, drop, retry }
}
