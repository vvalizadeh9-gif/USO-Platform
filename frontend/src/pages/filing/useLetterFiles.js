// UEP-35: the letter's Scan and Attachments files. Each file is checked in the
// browser (type, size, how many), uploaded on its own, and kept as a card:
// uploading → ready (with its scan id) or error (with why). Preview links use
// object URLs, released when a file is removed or the letter goes away.
import { useCallback, useEffect, useRef } from 'react'
import { MAX_FILES, canPreview, extOf, fileCount, fileError } from '../../lib/letterFiles'
import { uploadScan } from './api'

let seq = 0
const PICTURE_PREVIEW = new Set(['jpg', 'jpeg', 'png', 'webp'])

function cardFor(file, rule) {
  const key = `f${(seq += 1)}`
  const error = fileError(file, rule)
  const url = !error && canPreview(file.name) && typeof URL.createObjectURL === 'function'
    ? URL.createObjectURL(file) : null
  return {
    key, name: file.name, size: file.size, status: error ? 'error' : 'uploading', error,
    url, thumb: url && PICTURE_PREVIEW.has(extOf(file.name)) ? url : null, id: null,
  }
}

const release = (card) => { if (card?.url && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(card.url) }

/** `letter` holds `scans` and `attachments`; `setLetter` takes an updater. */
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

  const add = useCallback((rule, files) => {
    const room = MAX_FILES - fileCount(latest.current)
    const cards = files.map((file, i) => {
      const card = cardFor(file, rule)
      if (!card.error && i >= room) {
        release(card)
        return { ...card, status: 'error', url: null, thumb: null, error: `A letter takes up to ${MAX_FILES} files.` }
      }
      return card
    })
    setLetter((l) => ({ ...l, [rule.key]: [...(l[rule.key] || []), ...cards] }))
    cards.forEach((card, i) => {
      if (card.status !== 'uploading') return
      uploadScan(files[i])
        .then((out) => patch(rule.key, card.key, { status: 'ready', id: out.scan_id }))
        .catch((err) => patch(rule.key, card.key, {
          status: 'error',
          error: err?.response?.data?.detail?.message || 'The file could not be uploaded. Try again.',
        }))
    })
  }, [setLetter, patch])

  const remove = useCallback((rule, key) => {
    setLetter((l) => {
      release(l[rule.key].find((c) => c.key === key))
      return { ...l, [rule.key]: l[rule.key].filter((c) => c.key !== key) }
    })
  }, [setLetter])

  return { add, remove }
}
