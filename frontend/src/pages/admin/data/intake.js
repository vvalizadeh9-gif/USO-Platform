/** The words and numbers of a file on its way in. No React here. */

/** The steps of the header, in order: `[icon, name, what it says before]`. */
export const STEPS = [
  ['upload', 'Upload', 'Choose a file'],
  ['search', 'Read', 'UEP finds its kind'],
  ['compare', 'Compare', 'See what changes'],
  ['database', 'Bring in', 'You decide'],
]

const STEP_AT = { idle: -1, send: 0, read: 1, compare: 2, review: 3, save: 3, done: 4 }

/** The step a phase stands on: -1 before the first, 4 after the last. */
export const stepAt = (phase) => STEP_AT[phase]

/** Phases in which the server or the line is at work. */
export const isBusy = (phase) => ['send', 'read', 'compare', 'save'].includes(phase)

export const clockText = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

export function sizeText(bytes) {
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

export const percentOf = (sent) => Math.floor(sent * 100)

/** Seconds still to send at the pace so far, or null while it cannot be told. */
export function secondsLeft(sent, elapsedMs) {
  if (sent <= 0 || elapsedMs < 500) return null
  return Math.max(1, Math.round(((elapsedMs / sent) * (1 - sent)) / 1000))
}

const KIND_NAMES = { cpm: 'CPM file', work: 'Drive tests and letters', budget: 'Budget file', mojri: 'Mojri list' }

/** What a step says: what it found once passed, how it is going while on it. */
export function stepText(index, { phase, file, sent, left, waited, kind }) {
  const at = stepAt(phase)
  if (index > at) return STEPS[index][2]
  if (index < at) return [`${sizeText(file.size)} arrived`, KIND_NAMES[kind] ?? 'Read', 'Compared', 'In UEP'][index]
  if (phase === 'send') return `${percentOf(sent)}%${left ? ` · ${left} s left` : ''}`
  if (phase === 'review') return 'Waiting for you'
  return `${{ read: 'Reading', compare: 'Comparing', save: 'Bringing in' }[phase]}, ${clockText(waited)}`
}
