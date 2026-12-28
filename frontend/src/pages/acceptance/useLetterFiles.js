// The files of a letter or a recovery (UEP-35). Each one is checked in the
// browser (type, size, how many), uploaded on its own, and kept as a card:
// uploading, then ready (with its scan id) or error (with why). Preview links
// use object URLs, released when a file is removed or the form goes away.
import { useCallback, useEffect, useRef } from 'react'
import { MAX_FILES, canPreview, fileCount, fileError } from '../../lib/letterFiles'
import { uploadScan } from './api'

let seq = 0

function cardFor(file, rule) {
  const key = `f${(seq += 1)}`
  const error = fileError(file, rule)
  const url = !error && canPreview(file.name) && typeof URL.createObjectURL === 'function'
    ? URL.createObjectURL(file) : null
  return {
    key, name: file.name, status: error ? 'error' : 'uploading', error,
    url, id: null, percent: 0, file,
  }
}

const release = (card) => { if (card?.url && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(card.url) }

/** `letter` holds `scans` and `attachments`; `setLetter` takes an updater.
 * @returns {{ add: (rule: object, files: File[]) => void, remove: (rule: object, key: string) => void, retry: (rule: object, key: string) => void }} */
export default function useLetterFiles(letter, setLetter) {
  const latest = useRef(letter)
  latest.current = letter

  useEffect(() => () => {
    const l = latest.current
    ;[...(l.scans || []), ...(l.attachments || [])].forEach(release)
  }, [])

  const patch = useCallback((ruleKey, key, change) => {
    setLetter((l) => ({ ...l, [ruleKey]: l[ruleKey].map((c) => (c.key === key ? { ...c, ...change } : c)) }))
  }, [setLetter])

  const send = useCallback((rule, key, file) => {
    uploadScan(file, (percent) => patch(rule.key, key, { percent }))
      .then((out) => patch(rule.key, key, { status: 'ready', id: out.scan_id, percent: 100 }))
      .catch((err) => patch(rule.key, key, {
        status: 'error', canRetry: true,
        error: err?.response?.data?.detail?.message || 'The upload stopped.',
      }))
  }, [patch])

  const retry = useCallback((rule, key) => {
    const card = latest.current[rule.key].find((c) => c.key === key)
    patch(rule.key, key, { status: 'uploading', error: null, percent: 0 })
    send(rule, key, card.file)
  }, [patch, send])

  const add = useCallback((rule, files) => {
    const room = MAX_FILES - fileCount(latest.current)
    const cards = files.map((file, i) => {
      const card = cardFor(file, rule)
      if (!card.error && i >= room) {
        release(card)
        return { ...card, status: 'error', url: null, error: `This takes up to ${MAX_FILES} files.` }
      }
      return card
    })
    setLetter((l) => ({ ...l, [rule.key]: [...(l[rule.key] || []), ...cards] }))
    cards.forEach((card, i) => {
      if (card.status !== 'uploading') return
      send(rule, card.key, files[i])
    })
  }, [setLetter, send])

  const remove = useCallback((rule, key) => {
    setLetter((l) => {
      release(l[rule.key].find((c) => c.key === key))
      return { ...l, [rule.key]: l[rule.key].filter((c) => c.key !== key) }
    })
  }, [setLetter])

  return { add, remove, retry }
}
