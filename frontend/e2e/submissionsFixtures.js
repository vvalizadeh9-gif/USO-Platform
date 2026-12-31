// Acceptance › Submissions (UEP-21) payloads, shaped from api/submissions.py,
// at production size: forty sites in Ready, forty batches, so "the page never
// scrolls" means something. Names, numbers and dates are mock data.

const PROVINCES = ['فارس', 'هرمزگان', 'کرمان', 'سیستان و بلوچستان', 'تهران']
const REGIONS = ['South', 'South East', 'South East', 'South East', 'North']
const REASONS = ['new_dt', 'missed', 'became_target', 'resend']

const iso = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10)

export function summary({ scoped = false, canAct = true, isPM = true } = {}) {
  return {
    ready: { villages: 64, sites: 41, reasons: { all: 64, new_dt: 30, missed: 20, became_target: 12, resend: 2 } },
    batches: { sent: 40, waiting: 130 },
    follow_up: { late: 9, oldest_days: 41, raised: 3, not_raised: 6 },
    mojri: { in_mojri: 312, waiting: 130, late: 9, as_of: iso(5), age_days: 5, stale: false, follow_up_days: 30 },
    in_draft: 0,
    cycle: { days: 14, next_number: 41, last_number: 40, last_date: iso(11), day: 11, due_in: 3 },
    owner: { id: 7, name: 'Amir' },
    can_act: canAct,
    is_pm: isPM,
    view_only: !canAct,
    scoped,
    regions: scoped ? ['South', 'South East'] : [],
  }
}

export function ready() {
  const sites = Array.from({ length: 41 }, (_, i) => {
    const n = 1 + (i % 3)
    return {
      work_item_id: 100 + i,
      site_code: `E${3400 + i}`,
      site_type: i % 4 ? 'New Site' : 'Add Tech',
      province: PROVINCES[i % 5],
      cra_region: REGIONS[i % 5],
      dt_date: iso(10 + i),
      villages_ready: n,
      villages_total: n,
      villages: Array.from({ length: n }, (_, j) => ({
        id: 1000 + i * 10 + j, code: String(374000 + i * 10 + j), name: `آبادی ${i}-${j}`, reason: REASONS[i % 4], ssv: true,
      })),
    }
  })
  return { counts: summary().ready.reasons, sites, villages: 64 }
}

const letters = (n) => ({
  sent_on: iso(14 * (41 - n)),
  mtn: { no: `${4800 + n}/1405`, date: iso(14 * (41 - n)), file_id: n, file_name: `MTN-${4800 + n}.pdf` },
  ict: n % 3 ? { no: `${9100 + n}`, date: iso(14 * (41 - n) - 6), file_id: null, file_name: null } : { no: null, date: null, file_id: null },
  cra: { no: null, date: null, file_id: null },
})

export function batches() {
  return {
    rows: Array.from({ length: 40 }, (_, i) => {
      const n = 40 - i
      const l = letters(n)
      return {
        number: n, status: n === 38 ? 'follow_up' : n > 38 ? 'sent' : 'closed', imported: n < 38,
        mtn_letter_date: l.mtn.date, letters: l, letters_recorded: 1 + (l.ict.no ? 1 : 0),
        mojri: n > 38 ? { in_mojri: 40, waiting: 24, follow_up: 0, resent: 0 } : { in_mojri: 90, waiting: 0, follow_up: n === 38 ? 6 : 0, resent: 0 },
        villages: 64 + n, sites: 41,
      }
    }),
  }
}

function villages(n, sent) {
  return Array.from({ length: 64 }, (_, i) => ({
    item_id: n * 1000 + i, village_id: 5000 + i, village_code: String(252000 + i), village_name: `آبادی ${i}`,
    work_item_id: 100 + Math.floor(i / 2), site_code: `E${8500 + Math.floor(i / 2)}`, site_type: 'New Site',
    province: PROVINCES[i % 5], cra_region: REGIONS[i % 5], reason: 'new_dt',
    mojri: sent ? ['in_mojri', 'waiting', 'follow_up'][i % 3] : null,
  }))
}

export function batch(number, { draft = false } = {}) {
  return {
    number, status: draft ? 'draft' : 'sent', imported: false, sent_at: draft ? null : `${iso(11)}T09:00:00Z`,
    letters: draft ? { sent_on: null, mtn: { no: null, date: null, file_id: null }, ict: { no: null, date: null, file_id: null }, cra: { no: null, date: null, file_id: null } } : letters(number),
    mojri: draft ? null : { in_mojri: 22, waiting: 21, follow_up: 21, resent: 0 },
    villages_count: 64, sites_count: 32,
    regions: [{ name: 'South East', count: 38 }, { name: 'South', count: 13 }, { name: 'North', count: 13 }],
    days_since_sent: draft ? null : 11, follow_up_days: 30,
    excel_filename: `MTN_Irancell_Drive_Test_${number}.xlsx`,
    villages: villages(number, !draft),
  }
}

export function followUp() {
  const rows = Array.from({ length: 9 }, (_, i) => ({
    work_item_id: 700 + i, item_id: 900 + i, batch_number: 38, village_id: 7000 + i, site_code: `E${4100 + i}`, site_type: 'New Site',
    village_code: String(93800 + i), village_name: `آبادی ${i}`, province: PROVINCES[i % 5], cra_region: REGIONS[i % 5],
    sent_at: iso(41 - i), waiting_days: 41 - i, raised_at: i < 3 ? `${iso(2)}T08:00:00Z` : null, raised_note: null,
  }))
  return { rows, late: 9, oldest_days: 41, raised: 3, not_raised: 6 }
}

export function yourVillages() {
  const statuses = ['in_draft', 'ready', 'waiting', 'follow_up', 'in_mojri']
  return {
    rows: Array.from({ length: 60 }, (_, i) => ({
      work_item_id: 800 + i, village_id: 8000 + i, site_code: `E${2100 + i}`, site_type: 'New Site', village_code: String(70300 + i),
      village_name: `آبادی ${i}`, province: PROVINCES[i % 2], cra_region: REGIONS[i % 2],
      status: statuses[i % 5], days: 41, batch_number: 39, outside_uep: false,
      mtn_letter_date: statuses[i % 5] === 'ready' || statuses[i % 5] === 'in_draft' ? null : iso(20), sent_at: iso(20),
    })),
  }
}

/** A follow-up with one late village that went to ICT before UEP. */
export function followUpOutside() {
  const all = followUp()
  const [first, ...rest] = all.rows
  return { ...all, rows: [{ ...first, batch_number: null }, ...rest] }
}

/** GET /submissions/cpm-only: DT done in CPM without an SSV report (UEP-62). */
export function cpmOnly() {
  const row = (i) => ({
    work_item_id: 600 + i, village_id: 6000 + i, village_code: String(81000 + i), village_name: `آبادی ${i}`,
    site_code: `E${6100 + i}`, site_type: 'New Site', province: PROVINCES[i % 5], cra_region: REGIONS[i % 5], dt_date: iso(50 + i), counted: i > 11,
  })
  return { no_ssv: 12, counted: 6, rows: Array.from({ length: 18 }, (_, i) => row(i)), mismatch: [row(30), row(31)] }
}

/** POST /submissions/share: the package of a selection. */
export function share() {
  const head = ['ردیف', 'کد آبادی', 'استان', 'آبادی های تحت پوشش', 'Site ID', 'Comment']
  return {
    villages: 64, sites: 41, reports: 61, size_bytes: 74000000, excel_name: 'MTN_Irancell_Drive_Test_40.xlsx',
    parts: [{ part: 1, name: 'MTN_Irancell_Drive_Test_40.zip', provinces: PROVINCES }],
    table: [head, ...Array.from({ length: 5 }, (_, i) => [i + 1, String(252000 + i), PROVINCES[i % 5], `آبادی ${i}`, `E${8500 + i}`, ''])],
    link: null,
  }
}

export const COORDINATOR = { id: 3, username: 'coord', full_name: 'Farid', role: { name: 'Coordinator' }, must_change_password: false }
export const VIEWER = { id: 4, username: 'viewer', full_name: 'Viewer', role: { name: 'Viewer' }, must_change_password: false }

/** Route /submissions/** after signIn (later routes win), method-aware. */
export async function mockSubmissions(page, { role = 'owner', calls = [] } = {}) {
  const scoped = role === 'coordinator'
  const canAct = role === 'owner' || role === 'pm'
  await page.route('**/api/v1/submissions/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.replace('/api/v1/submissions', '')
    const method = req.method()
    calls.push(`${method} ${path}`)
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (method === 'POST' && path === '/share') return json(share())
    if (method === 'POST' && path === '/share/link') return json({ id: 5, token: 'mock-token', expires_at: new Date(Date.now() + 7 * 86400000).toISOString() }, 201)
    if (method === 'POST' && path === '/batches') return json({ number: 41 }, 201)
    if (method !== 'GET') return json({ status: 'ok' })
    if (path === '/summary') return json(summary({ scoped, canAct, isPM: role === 'pm' }))
    if (path === '/ready') return json(ready())
    if (path === '/batches') return json(batches())
    if (path === '/cpm-only') return json(cpmOnly())
    if (path === '/follow-up') return json(followUp())
    if (path === '/villages') return json(yourVillages())
    if (path === '/owner/candidates') return json({ rows: [
      { id: 7, name: 'Amir Rahimi', regions: ['North', 'North West'], is_owner: true },
      { id: 8, name: 'Zohreh Abouzari', regions: ['North East', 'South', 'South West'], is_owner: false },
      { id: 9, name: 'Hossein Zanganeh', regions: [], is_owner: false },
    ] })
    const m = /^\/batches\/(\d+)$/.exec(path)
    if (m) return json(batch(Number(m[1]), { draft: Number(m[1]) === 41 }))
    return json({ rows: [] })
  })
}
