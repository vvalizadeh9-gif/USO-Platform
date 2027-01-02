// The problems of a health check, for the Fix queue, the fix team's Home and
// Health check review, and the repeat drive tests (UEP-130).
import { remediations } from './workFixtures.js'

const DAY = 86400000
const ago = (days) => new Date(Date.now() - days * DAY).toISOString()

/** One team's queue: 23 sites, the oldest four late. */
export const myFixes = remediations.slice(0, 23).map((fix) => ({ ...fix, category: 'Temp Power', owner_role: 'CpgPower', with_pm: false, to_confirm: false }))

export const fixHome = {
  totals: { assigned: 64, resolved: 31, sent_on: 10, basket: myFixes.length, late: myFixes.filter((f) => f.days_late > 0).length, days_to_fix: 4.6 },
  sites: myFixes.slice(0, 10),
}

const past = (i, more) => ({
  id: `p${i}`, fix_id: 600 + i, work_item_id: 9700 + i, site_code: `SITE-${78000 + i}`, province: 'یزد', category: 'Temp Power',
  received_at: ago(12 + i), finished_at: ago(5 + i), days: 7, comment: 'کابل تعویض شد', next_check: ['to_confirm', 'passed', 'came_back', 'waiting'][i % 4], ...more,
})
export const teamHistory = Array.from({ length: 14 }, (_, i) => past(i, i % 3 ? { resolved: true } : { resolved: false, sent_to: 'Managed Service', next_check: null }))
export const problemHistory = Array.from({ length: 14 }, (_, i) => past(i, { owner_role: 'CpgPower', resolved_by: 'Ali Ahmadi', moves: i % 4, next_check: 'passed' }))

export const journey = {
  steps: [
    { at: ago(20), text: 'Not normal: 4G', person: 'Reza Karimi', role: 'Contractor', comment: '4G: برق سایت قطع است', kind: 'step' },
    { at: ago(19), text: 'Sent to', person: 'Sara PM', role: 'PM', team: 'CPG Project', kind: 'step' },
    { at: ago(16), text: 'Not my area, sent to', person: 'Mina Rad', role: 'CpgRolloutPM', team: 'Temp Power', comment: 'این مورد مربوط به برق است', kind: 'step' },
  ],
  now: { role: 'CpgPower', team: 'Temp Power', since: ago(16), days: 16, days_late: 9, due_at: ago(9) },
  total_days: 20, file: { name: 'site-photos.zip', size: 3400000 },
}

const village = (i, newPo) => ({ id: 4000 + i, code: `370${i}`, name: 'گلزار', new_po: newPo })
export const repeatTests = {
  rows: Array.from({ length: 9 }, (_, i) => ({
    id: i + 1, work_item_id: 9800 + i, site_code: `SITE-${79000 + i}`, province: ['کرمان', 'یزد'][i % 2], villages_before: 1 + (i % 3), villages_after: 3 + (i % 3),
    added: [village(i * 2, i % 2 === 0), village(i * 2 + 1, false)], first_contractor: 'پیشرو فن', contractor: i % 4 ? 'پیشرو فن' : null, first_test_on: '2026-06-02',
    second_test_on: i > 4 ? '2026-12-20' : null, is_open: i <= 4, is_assigned: i % 4 > 0, po: i % 2 ? 'none' : 'new', reason: i % 2 ? 'The new villages were Aghmari before' : '1 completely new village',
  })),
  totals: { tested: 1200, twice: 4, open: 5, new_po: 5 }, missed: 3,
}
