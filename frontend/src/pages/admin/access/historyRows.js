import { roleText } from '../people/roles'
import { LEVEL_NAME, appsOf, changesOf } from './apps'

const word = (level) => LEVEL_NAME[level ?? 'none'].toLowerCase()

/** GET /admin/access/history as HistorySheet's rows. */
export const accessHistory = (catalogue) => {
  const names = Object.fromEntries(appsOf(catalogue).flatMap((app) => app.tabs.map((tab) => [tab.key, `${app.name}: ${tab.name}`])))
  const labels = Object.fromEntries(catalogue.map((f) => [f.key, f.label]))
  const name = (key) => names[key] ?? labels[key] ?? key
  const did = ({ action, before, after, reason }) => {
    const b = before ?? {}
    const a = after ?? {}
    switch (action) {
      case 'access.role_created': return `added the role ${a.role}`
      case 'access.role_deleted': return `deleted the role ${b.role}`
      case 'access.role_grant_changed': {
        const keys = new Set([...Object.keys(b.grants ?? {}), ...Object.keys(a.grants ?? {})])
        const all = changesOf(b.grants ?? {}, Object.fromEntries([...keys].map((key) => [key, a.grants?.[key] ?? 'none'])))
        const said = Object.entries(all).map(([key, level]) => `${name(key)} from ${word(b.grants?.[key])} to ${word(level)}`)
        return `changed ${roleText(a.role)}: ${said.join(', ') || 'its settings'}`
      }
      case 'access.user_override_changed':
        return `changed ${a.user ?? b.user}: ${name(a.feature ?? b.feature)} from ${word(b.effective)} to ${word(a.effective)}${reason ? `. ${reason}` : ''}`
      case 'access.user_override_expired': return `${name(b.feature)} went back to the role on its end date`
      default: return reason || action
    }
  }
  return ({ items }) => items.map((h) => ({ key: h.id, at: h.created_at, who: h.who, did: did(h) }))
}
