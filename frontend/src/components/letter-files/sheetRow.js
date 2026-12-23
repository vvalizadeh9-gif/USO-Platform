const isCode = (cell, code) => cell != null && String(cell).trim().toLowerCase() === code

/** The row of an Excel sheet that names the village, or -1. */
export function rowOfVillage(sheet, code) {
  if (!sheet || !code) return -1
  const wanted = String(code).trim().toLowerCase()
  return sheet.rows.findIndex((cells) => cells.some((cell) => isCode(cell, wanted)))
}
