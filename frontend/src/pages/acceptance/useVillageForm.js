import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { tehranTodayIso } from '../../lib/dtDate'
import { PROOF_RULE, SCAN_RULE, ruleFor } from '../../lib/letterFiles'
import { newRequestId } from '../../lib/requestId'
import { blankForm, formProblems, isChanged, serverProblems } from './formModel'
import { hasRejection } from './villageModel'
import { useFileDrop } from './useFileDrop'
import useLetterFiles from './useLetterFiles'

/** Dropped files, by the box they belong in. */
function groupByRule(list) {
  const out = new Map()
  for (const file of list) {
    const rule = ruleFor(file.name) ?? SCAN_RULE
    out.set(rule, [...(out.get(rule) ?? []), file])
  }
  return out
}

/**
 * The state of one village's form: its fields, its files, and what is wrong
 * with it, shown from the first try to save.
 * @param {{ row: object, acts: string[], book: object }} props
 */
export function useVillageForm({ row, acts, book }) {
  const [form, setForm] = useState(() => blankForm(row, acts[0]))
  const [tried, setTried] = useState(false)
  const [refused, setRefused] = useState({})
  const requestId = useRef(newRequestId())
  const today = useMemo(() => tehranTodayIso(), [])
  const files = useLetterFiles(form, setForm)

  // A changed form is a new request, and the server has not judged it yet.
  const put = useCallback((change) => {
    requestId.current = newRequestId()
    setRefused({})
    setForm((old) => ({ ...old, ...(typeof change === 'function' ? change(old) : change) }))
  }, [])
  const setPicks = useCallback((next) => put((old) => {
    const picks = typeof next === 'function' ? next(old.picks) : next
    return hasRejection(picks) ? { picks } : { picks, category: '', owner: '' }
  }), [put])
  const setReason = useCallback((category) => put({ category, owner: book.ownerFor(category) }), [put, book])
  const setAct = useCallback((act) => {
    setTried(false)
    // What is typed goes along to the other form.
    put((old) => { const next = blankForm(row, act); return { ...next, comment: next.comment || old.comment } })
  }, [put, row])

  const drop = useFileDrop(useCallback((list) => {
    if (form.act === 'recover') { files.add(PROOF_RULE, list); return }
    if (form.act !== 'letter') return
    groupByRule(list).forEach((some, rule) => files.add(rule, some))
  }, [form.act, files]))

  const problems = formProblems(form, row, today)
  return {
    form, today, files, drop, put, setPicks, setReason, setAct, problems,
    shown: tried ? { ...problems, ...refused } : refused,
    changed: isChanged(form, blankForm(row, form.act)),
    requestId: () => requestId.current,
    tryNow: () => setTried(true),
    refuse: (err) => setRefused(serverProblems(err)),
  }
}

const WRONG = '[aria-invalid="true"], .wk-pick.is-wrong, .av-reasons.is-wrong [tabindex="0"], .av-say-one.is-wrong'
/** After a try that failed, the keyboard goes to the first field to fix. */
export function useFirstWrong(formRef, tries) {
  useEffect(() => { if (tries) formRef.current?.querySelector(WRONG)?.focus() }, [formRef, tries])
}
