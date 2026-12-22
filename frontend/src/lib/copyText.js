/** Where the browser keeps the clipboard closed, the older way through a
 * selected field still works. `host` stays inside an open dialog, which would
 * take the focus back otherwise. */
function copyBySelection(text, host) {
  const box = Object.assign(document.createElement('textarea'), { value: text, className: 'sr-only' })
  const before = document.activeElement
  host.append(box)
  box.select()
  const done = document.execCommand('copy')
  box.remove()
  before?.focus?.({ preventScroll: true })
  if (!done) throw new Error('copy refused')
}

/** Puts text on the clipboard; rejects when the browser refuses both ways.
 * @param {string} text @param {HTMLElement} [host] */
export async function copyText(text, host = document.body) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    copyBySelection(text, host)
  }
}
