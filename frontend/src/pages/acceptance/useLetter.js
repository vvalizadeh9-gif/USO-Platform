import { useCallback, useMemo, useRef, useState } from 'react'
import { tehranTodayIso } from '../../lib/dtDate'
import { SCAN_RULE, ruleFor } from '../../lib/letterFiles'
import { newRequestId } from '../../lib/requestId'
import { resolveLines, saveUpdate } from './api'
import { letterBody, serverProblems } from './formModel'
import { allRowsApproved, blankMany, letterItems, manyProblems, pastedLines, whyOf, withFound, withoutRow } from './letterModel'
import useLetterFiles from './useLetterFiles'
import { APPROVED, REJECTED } from './villageModel'

/** Every village has a result for every open technology, so a press changes it, never clears it. */
const withPick = (letter, id, tech, result) => {
  const picks = { ...letter.picks[id], [tech]: result }
  const { [id]: _why, ...whys } = letter.whys
  return { ...letter, picks: { ...letter.picks, [id]: picks }, whys: Object.values(picks).includes(REJECTED) ? letter.whys : whys }
}

/** The state of one letter over many villages: what is filled in, what is
 * wrong with it, and how its villages are found and sent. */
export function useLetter(authority, book) {
  const [letter, setLetter] = useState(blankMany)
  const [tried, setTried] = useState(false)
  const [refused, setRefused] = useState({})
  const [finding, setFinding] = useState(false)
  const requestId = useRef(newRequestId())
  const today = useMemo(() => tehranTodayIso(), [])
  const files = useLetterFiles(letter, setLetter)

  const put = useCallback((change) => {
    requestId.current = newRequestId()
    setRefused({})
    setLetter((old) => (typeof change === 'function' ? change(old) : { ...old, ...change }))
  }, [])

  /** Finds pasted lines. @returns {Promise<number>} how many villages came in */
  const addText = useCallback(async (text) => {
    const lines = pastedLines(text)
    if (!lines.length) {
      if (text.trim()) put((old) => withFound(old, { villages: [], refused: [{ line: text.trim(), reason: 'needs site ID-village ID' }] }))
      return 0
    }
    setFinding(true)
    try {
      const found = await resolveLines(authority, lines)
      put((old) => withFound(old, found))
      return found.villages.length
    } finally {
      setFinding(false)
    }
  }, [authority, put])

  const problems = manyProblems(letter, book, today)
  return {
    letter, today, files, finding, tried, problems,
    shown: tried ? { ...problems, ...refused } : refused,
    put,
    addText,
    addRows: (rows) => put((old) => withFound(old, { villages: rows, refused: [] })),
    dropRefused: (line) => put((old) => ({ ...old, refused: line === null ? [] : old.refused.filter((r) => r.line !== line) })),
    remove: (id) => put((old) => withoutRow(old, id)),
    approveAll: () => put(allRowsApproved),
    pick: (id, tech, result) => put((old) => withPick(old, id, tech, result === old.picks[id][tech] && result === REJECTED ? APPROVED : result)),
    setWhy: (id, patch) => put((old) => ({ ...old, whys: { ...old.whys, [id]: { ...whyOf(old, id), ...patch } } })),
    addFiles: (list) => list.forEach((file) => files.add(ruleFor(file.name) ?? SCAN_RULE, [file])),
    tryNow: () => setTried(true),
    refuse: (err) => setRefused(serverProblems(err)),
    send: () => saveUpdate(letterBody({ authority, letter, items: letterItems(letter), requestId: requestId.current })),
    restart: () => { put(blankMany()); setTried(false) },
  }
}
