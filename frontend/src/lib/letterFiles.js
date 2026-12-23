// UEP-35: what a letter's two file boxes accept, checked in the browser
// before anything uploads. The server checks every file again
// (services/evidence_store.py SCAN_EXTENSIONS / ATTACHMENT_EXTENSIONS).

/** The server's per-file limit (core/config.py max_upload_mb). */
export const MAX_FILE_MB = 20
/** At most this many files on one letter (evidence_store.MAX_FILES_PER_SUBMISSION). */
export const MAX_FILES = 10

export const SCAN_RULE = Object.freeze({
  key: 'scans',
  label: 'Scan',
  exts: ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'tif', 'tiff'],
  hint: 'PDF or picture',
  names: 'PDF, JPG, PNG, WEBP, HEIC or TIFF',
})

export const ATTACHMENT_RULE = Object.freeze({
  key: 'attachments',
  label: 'Attachments',
  exts: ['xls', 'xlsx', 'csv', 'zip'],
  hint: 'Excel, CSV, ZIP',
  names: 'XLS, XLSX, CSV or ZIP',
})

/** What shows that a village is recovered (UEP-82): any of the two. */
export const PROOF_RULE = Object.freeze({
  key: 'scans',
  label: 'File',
  exts: [...SCAN_RULE.exts, ...ATTACHMENT_RULE.exts],
  hint: 'PDF, picture, Excel, ZIP',
  names: 'PDF, a picture, Excel, CSV or ZIP',
})

export const LETTER_RULES = [SCAN_RULE, ATTACHMENT_RULE]

/** Browsers show these inline; HEIC and TIFF only download. */
const PREVIEWABLE = new Set(['pdf', 'jpg', 'jpeg', 'png', 'webp'])
const PICTURES = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'tif', 'tiff'])

export const extOf = (name) => {
  const m = /\.([^./\\]+)$/.exec(String(name || ''))
  return m ? m[1].toLowerCase() : ''
}

export const acceptAttr = (rule) => rule.exts.map((e) => `.${e}`).join(',')

export const canPreview = (name) => PREVIEWABLE.has(extOf(name))

/** The Carbon icon for a file's card. */
export function iconFor(name) {
  const ext = extOf(name)
  if (ext === 'pdf') return 'document--pdf'
  if (PICTURES.has(ext)) return 'image'
  if (ext === 'zip') return 'archive'
  return 'data-table'
}

/** 1.2 MB, 340 KB, 12 B. */
export function formatBytes(bytes) {
  const n = Number(bytes) || 0
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`
  if (n >= 1024) return `${Math.round(n / 1024)} KB`
  return `${n} B`
}

/** Which box a dropped file belongs in, or null. */
export const ruleFor = (name) => LETTER_RULES.find((r) => r.exts.includes(extOf(name))) || null

/** Why a file cannot go in this box, or null. Shown on the file's own card,
 * under its name, so the name is not repeated. */
export function fileError(file, rule, maxMb = MAX_FILE_MB) {
  if (!rule.exts.includes(extOf(file?.name))) return `Not accepted here. Use ${rule.names}.`
  if (!file.size) return 'The file is empty.'
  if (file.size > maxMb * 1024 * 1024) return `${formatBytes(file.size)} is too big. The limit is ${maxMb} MB.`
  return null
}

/** Every uploaded file's id, for the request's scan_ids. */
export const fileIds = (letter) => [...(letter.scans || []), ...(letter.attachments || [])]
  .filter((f) => f.status === 'ready' && f.id).map((f) => f.id)

export const isUploading = (letter) => [...(letter.scans || []), ...(letter.attachments || [])]
  .some((f) => f.status === 'uploading')

export const fileCount = (letter) => [...(letter.scans || []), ...(letter.attachments || [])]
  .filter((f) => f.status !== 'error').length
