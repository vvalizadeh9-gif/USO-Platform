import { dayText } from '../../kit/words'

/** "CPM 14051007" from the name of its file. */
export const shortName = (filename) => filename.replace(/\.xlsx?$/i, '')
export const cpmName = (file) => `${shortName(file.filename)} · ${dayText(file.at)}`
