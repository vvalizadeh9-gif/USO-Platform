import { useCallback, useEffect, useRef, useState } from 'react'
import { useMatch, useNavigate, useSearchParams } from 'react-router-dom'
import Glyph from '../../components/insights-kit/Glyph'
import { EXPLORER_PATH, explorerListPath } from '../../lib/explorerLinks'

const SEARCH_DELAY = 250
const PLACEHOLDER = 'Site ID, village ID, village or province'

const isTyping = (el) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))

/** `/`, and Ctrl K or ⌘K anywhere, focus the search -- not over an open panel. */
function useSearchKeys(inputRef) {
  useEffect(() => {
    const onKey = (e) => {
      const isCtrlK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'
      const isSlash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target)
      if (!(isCtrlK || isSlash) || document.querySelector('[aria-modal="true"]')) return
      e.preventDefault()
      inputRef.current?.focus()
      inputRef.current?.select()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [inputRef])
}

/** The list's search in the URL (`q`). From a site page it opens the list. */
function useListQuery() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const onList = Boolean(useMatch(EXPLORER_PATH))
  const setQuery = (q) => {
    if (!onList) {
      if (q) navigate(explorerListPath({ q }))
      return
    }
    const next = new URLSearchParams(params)
    if (q) next.set('q', q)
    else next.delete('q')
    setParams(next, { replace: true })
  }
  return [onList ? params.get('q') || '' : '', setQuery]
}

/** Explorer's own search, the only search of its pages. The URL follows a
 * moment after typing stops. */
export default function ExplorerSearch() {
  const [query, setQuery] = useListQuery()
  const [text, setText] = useState(query)
  const [open, setOpen] = useState(false)
  const inputRef = useRef(null)
  const sent = useRef(query)
  const send = useRef(setQuery)
  send.current = setQuery
  useSearchKeys(inputRef)

  const commit = useCallback((q) => {
    sent.current = q
    send.current(q)
  }, [])
  // The URL changed on its own (Back, Clear): the field follows it.
  useEffect(() => {
    if (query === sent.current) return
    sent.current = query
    setText(query)
  }, [query])
  useEffect(() => {
    const term = text.trim()
    if (term === sent.current) return undefined
    const timer = setTimeout(() => commit(term), SEARCH_DELAY)
    return () => clearTimeout(timer)
  }, [text, commit])

  const clear = () => {
    setText('')
    commit('')
    inputRef.current?.focus()
  }
  return (
    <div className={`xp-search${text ? ' is-set' : ''}`} role="search">
     <div>
      <Glyph name="search" />
      <input ref={inputRef} type="text" value={text} placeholder={open ? PLACEHOLDER : 'Search'} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} aria-label={`Search by ${PLACEHOLDER}`}
        aria-keyshortcuts="/ Control+K" autoComplete="off" spellCheck={false}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape' && text) clear() }} />
      {text
        ? <button type="button" aria-label="Clear the search" onClick={clear}><Glyph name="close" size={18} /></button>
        : <kbd aria-hidden="true">Ctrl K</kbd>}
     </div>
    </div>
  )
}
