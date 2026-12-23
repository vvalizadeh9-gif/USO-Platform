/** True when a key press came from a field the person is typing in; a tick box
 * is not one. */
export function isTyping(target) {
  if (!(target instanceof Element)) return false
  if (target.isContentEditable || target.closest('textarea, select, [role="listbox"]')) return true
  return target.tagName === 'INPUT' && target.type !== 'checkbox'
}

/** A key that may mean something to the page: no field, no question over the
 * page, and none of the browser's own keys. */
export function isPlainKey(e) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return false
  return !document.querySelector('[aria-modal="true"]')
}
