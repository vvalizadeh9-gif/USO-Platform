import iranMap from '../../insights/map/iranMap.json'

/** Iran's 31 provinces as the Admin pages use them: by English name, with
 * the shape and the place of the label on the map. UEP's own rows
 * (GET /reference/provinces) have the Persian name and the id. */
export const PROVINCES = Object.entries(iranMap.provinces)
  .map(([fa, p]) => ({ fa, name: p.en, path: p.path, at: p.label }))
export const BY_NAME = [...PROVINCES].sort((a, b) => a.name.localeCompare(b.name))
export const MAP_BOX = iranMap.viewBox
export const provinceOf = (name) => PROVINCES.find((p) => p.name === name)

/** All of Iran, in place of a list of names. */
export const ALL = 'all'

const ENGLISH = Object.fromEntries(PROVINCES.map((p) => [p.fa, p.name]))
export const englishName = (fa) => ENGLISH[fa] ?? fa
/** The ids of these English names, from GET /reference/provinces. */
export const idsOf = (names, rows) => rows.filter((row) => names.includes(englishName(row.name))).map((row) => row.id)

/** Provinces in a few words. */
export function placesText(places) {
  if (places === ALL) return 'All of Iran'
  if (!places.length) return 'No province yet'
  return places.length > 3 ? `${places[0]} and ${places.length - 1} more` : places.join(', ')
}

// The small map: the country is one mask that the browser draws once, however
// many rows show it; only the chosen provinces are drawn per row.
const rough = (path) => path.replace(/\d+\.\d+/g, (n) => Math.round(n))
export const SMALL = Object.fromEntries(PROVINCES.map((p) => [p.name, rough(p.path)]))
const country = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MAP_BOX}"><path d="${Object.values(SMALL).join('')}"/></svg>`
export const landStyle = { '--adm-iran': `url("data:image/svg+xml,${encodeURIComponent(country)}")` }
