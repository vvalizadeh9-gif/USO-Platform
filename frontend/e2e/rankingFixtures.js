// A Ranking payload at the real group sizes: 6 contractors, 4 coordinators and
// 10 regional managers, ten weekly steps, deterministic.
function lcg(seed) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const cumulative = (rand, steps, top) => {
  const out = []
  let v = 0
  for (let i = 0; i < steps; i += 1) {
    v += Math.round(rand() * top)
    out.push(v)
  }
  return out
}

function person(name, seed, scale, steps) {
  const r = lcg(seed)
  const dt = cumulative(r, steps, 14 * scale)
  const ict = dt.map((v, i) => Math.round(v * (0.3 + i * 0.04) * (0.6 + r() * 0.4)))
  const cra = ict.map((v) => Math.round(v * (0.7 + r() * 0.2)))
  const both = cra.map((v) => Math.round(v * 0.85))
  const ot = dt.map((v) => Math.round(v * 0.6))
  const rej = cumulative(r, steps, 2 * scale)
  const pending = (a) => dt.map((v, i) => Math.max(v - a[i], 0))
  return {
    id: name, name, initial: name[0],
    counts: { dt, ot, ict, cra, both, rej },
    approved: { ict, cra, both },
    remaining: { ict: pending(ict), cra: pending(cra), both: pending(both) },
  }
}

const group = (names, seed, scale, steps) => names.map((n, i) => person(n, seed + i * 7, scale, steps))

export function rankingPayload({ canEdit = true } = {}) {
  const steps = 10
  const start = new Date(Date.UTC(2026, 9, 3))
  const weeks = Array.from({ length: steps }, (_, i) => {
    const a = new Date(start.getTime() + i * 7 * 86400000)
    const b = new Date(a.getTime() + 6 * 86400000)
    const iso = (d) => d.toISOString().slice(0, 10)
    return { label: `W${i + 1}`, start: iso(a), end: iso(b) }
  })
  return {
    steps: weeks, total: true,
    groups: {
      contractor: group(['PCOM', 'Rayan', 'Mobin', 'Sabanet', 'Dadeh', 'Tosee'], 11, 6, steps),
      coordinator: group(['Amir', 'Hossein', 'Sara', 'Neda'], 31, 12, steps),
      regional_manager: group(['Pirayesh', 'Nobakht', 'Karimi', 'Rezaei', 'Ahmadi', 'Hosseini', 'Moradi', 'Sadeghi', 'Taheri', 'Zare'], 53, 5, steps),
    },
    rules: [
      { item_key: 'dt', points: 1, enabled: true }, { item_key: 'ot', points: 1, enabled: true },
      { item_key: 'ict', points: 2, enabled: true }, { item_key: 'cra', points: 2, enabled: true },
      { item_key: 'both', points: 5, enabled: true }, { item_key: 'rej', points: -2, enabled: true },
    ],
    can_edit_rules: canEdit,
  }
}

export function rankingDrill() {
  const items = [1, 2, 3].map((i) => ({
    site_id: `T${i}K1`, village_id: `V-${i}`, village_name: `روستای ${i}`, province: 'تهران',
    contractor: 'PCOM', state: 'ICT approved', days: null,
  }))
  return { unit: 'villages', total: 3, villages: 3, sites: 3, items }
}
