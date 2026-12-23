// Words the pages of the Drive test app share (UEP-83).
import { gregorianText } from '../../components/DateText'
import { formatNumber } from '../../lib/numbers'
import { roleLabel } from '../../lib/roles'
import { provinceWords } from '../../lib/provinceNames'

/** "1 site", "1,200 sites". */
export const plural = (n, one, many = `${one}s`) => `${formatNumber(n)} ${n === 1 ? one : many}`

/** "5 Oct 2026", or "5 Oct" in the present year. */
export function shortDay(value, now = new Date()) {
  const text = gregorianText(value) ?? ''
  return text.replace(new RegExp(` ${now.getFullYear()}$`), '')
}

const HOUR = 3600000

/** The time to a moment, in whole days from one day on, else in hours. */
export function timeLeft(due, now = Date.now()) {
  if (!due) return null
  const hours = (new Date(due).getTime() - now) / HOUR
  const size = Math.abs(hours)
  const text = size >= 24 ? plural(Math.floor(size / 24), 'day') : `${Math.max(1, Math.ceil(size))} h`
  return { late: hours < 0, text: hours < 0 ? `${text} late` : `${text} left` }
}

/** A site found by its code, its province, or a village's name or code. */
export function matchesFind(row, text) {
  const wanted = text.trim().toLowerCase()
  if (!wanted) return true
  const names = [row.site_code, provinceWords(row.province), ...(row.villages || []).flatMap((v) => [v.name, v.code])]
  return names.some((name) => name != null && String(name).toLowerCase().includes(wanted))
}

/** A team in a list: its role's name without what is in brackets. */
export const teamLabel = (role) => (roleLabel(role) || '').replace(/ \(.*\)$/, '').replace('Project Manager', 'PM')
