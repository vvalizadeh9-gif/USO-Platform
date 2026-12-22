// The files of a letter, as the viewer shows them.

export const isSheet = (file) => /\.xlsx$/i.test(file.filename)

/** The scans first, then what came with them. */
export const filesOf = (letter) => {
  const files = letter?.evidence ?? []
  return [...files.filter((f) => f.kind === 'scan'), ...files.filter((f) => f.kind !== 'scan')]
}

const KINDS = { pdf: 'Scan', image: 'Scan', email: 'Email' }
const nameOfKind = (file) => (isSheet(file) ? 'Excel' : KINDS[file.viewer] ?? 'File')

/** "Scan", "Excel", "Email"; numbered when there are several of a kind. */
export function fileTabs(files) {
  return files.map((file, i) => {
    const kind = nameOfKind(file)
    const same = files.filter((f) => nameOfKind(f) === kind).length
    const place = files.slice(0, i + 1).filter((f) => nameOfKind(f) === kind).length
    return { value: String(file.id), label: same > 1 ? `${kind} ${place}` : kind }
  })
}

const isCode = (cell, code) => cell != null && String(cell).trim().toLowerCase() === code

/** The row of an Excel sheet that names the village, or -1. */
export function rowOfVillage(sheet, code) {
  if (!sheet || !code) return -1
  const wanted = String(code).trim().toLowerCase()
  return sheet.rows.findIndex((cells) => cells.some((cell) => isCode(cell, wanted)))
}
