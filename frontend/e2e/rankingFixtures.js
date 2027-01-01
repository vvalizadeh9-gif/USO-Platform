// Insights › Ranking (UEP-79), as the server answers it: the real sizes of the
// three groups, and one league long enough to scroll. The rule itself is
// tested in the backend; `payload` only lays the figures out the same way.
const GRADES = [
  { grade: 'A', from: 90, name: 'Very good' }, { grade: 'B', from: 80, name: 'Good' },
  { grade: 'C', from: 70, name: 'Fair' }, { grade: 'D', from: 0, name: 'Poor' },
]
const LEAST = { month: 5, year: 10, all: 10 }
export const OPEN = { year: 1405, month: 9 }

/** [name, done, base, not due yet, place by grade the month before] */
const PEOPLE = {
  contractor: [
    ['Novin Rasa', 90, 100, 4, 4], ['Kavir Towers', 200, 500, 20, 5], ['Zagros Netco', 240, 320, 12, 1],
    ['Pishro Fan', 150, 230, 9, 3], ['Arvand Tel', 120, 200, 8, 2], ['Damavand Link', 6, 8, 0, null],
  ],
  coordinator: [
    ['Farid Mohammadzadeh', 210, 350, 14, 2], ['Hossein Karimi', 180, 240, 9, 1], ['Zohreh Ahmadi', 166, 301, 11, 3],
    ['Behrouz Rostami', 130, 270, 12, null], ['Shirin Akbari', 120, 197, 7, 4],
  ],
  regional_manager: [
    ['Alireza Hosseinzadeh', 330, 500, 21, 1], ['نوبخت', 250, 420, 18, 2], ['Parviz Sadeghi', 146, 300, 9, 3], ['Leila Rahimi', 80, 138, 5, 4],
  ],
}
const long = (rows) => Array.from({ length: 24 }, (_, i) => [`Coordinator number ${i + 1}`, 300 - i * 9, 400, 2, (i + 3) % 24 + 1]).slice(0, rows)

/** The other works of a person: made up, but the same on every page. */
const OTHERS = ['ict', 'cra', 'both']
const gradesOf = (name, grade, work) => {
  const one = (i) => 'ABCD'[(name.length + i * 3) % 4]
  return { dt: one(0), ...Object.fromEntries(OTHERS.map((key, i) => [key, one(i + 1)])), [work]: grade }
}

const rowOf = ([name, qty, base, early, before], span, factor) => {
  const done = Math.round(qty * factor)
  const all = Math.round(base * factor)
  const graded = all >= LEAST[span]
  const pct = all ? Math.floor((100 * done) / all + 0.5) : null
  const level = GRADES.findIndex((g) => pct >= g.from)
  const next = graded && level > 0 && GRADES[level - 1]
  return {
    name, qty: done, base: all, pct, grade: graded ? GRADES[level].grade : null, reason: graded ? null : 'too_few',
    early: span === 'all' ? early : 0, months_without_plan: 0, level, before,
    to_next: next ? { count: Math.ceil(((next.from - 0.5) / 100) * all) - done, grade: next.grade } : null,
  }
}

const ORDER = {
  qty: (a, b) => b.qty - a.qty,
  pct: (a, b) => b.pct - a.pct || b.qty - a.qty,
  grade: (a, b) => a.level - b.level || b.pct - a.pct || b.qty - a.qty,
}
function groupOf(people, span, factor, work = 'dt') {
  const rows = people.map((p) => rowOf(p, span, factor))
  const place = (key, row) => {
    const at = rows.filter((r) => key === 'qty' || r.grade).sort(ORDER[key]).indexOf(row)
    return at < 0 ? null : at + 1
  }
  return rows
    .map(({ level: _, before, ...row }, i) => ({
      ...row,
      grades: gradesOf(row.name, row.grade, work),
      places: { qty: place('qty', rows[i]), pct: place('pct', rows[i]), grade: place('grade', rows[i]), grade_before: row.grade ? before : null },
    }))
    .sort((a, b) => a.places.qty - b.places.qty)
}

const FACTOR = { month: 0.12, year: 0.6, all: 1 }

/** The answer of GET /kpi/ranking/grade for an address. */
export function board(url) {
  const q = new URL(url).searchParams
  const [span, year, month] = [q.get('span') || 'all', Number(q.get('year')) || OPEN.year, Number(q.get('month')) || OPEN.month]
  const first = year === 1405 && month === 5
  const groups = Object.fromEntries(Object.entries(PEOPLE).map(([key, people]) => [key, groupOf(people, span, first ? 0 : FACTOR[span], q.get('work') || 'dt')]))
  return {
    work: q.get('work') || 'dt', span, year, month, from: span === 'all' ? null : '2026-03-21', to: '2026-12-02',
    is_open: year === OPEN.year && month === OPEN.month, first: { year: 1405, month: 5 }, open: OPEN,
    before: first ? null : { year, month: month - 1 },
    limits: { grades: GRADES, min_base: LEAST }, groups,
  }
}

/** The same with 24 coordinators, more than any screen holds. */
export function longBoard(url) {
  const data = board(url)
  return { ...data, groups: { ...data.groups, coordinator: groupOf(long(24), data.span, 1) } }
}

/** The answer of GET /kpi/ranking/grade/person. */
export function person(url) {
  const q = new URL(url).searchParams
  const planned = (q.get('span') || 'all') !== 'all'
  const rows = [['Kohgiluyeh & Boyer-Ahmad', 40, 45], ['Chaharmahal & Bakhtiari', 30, 33], ['East Azerbaijan', 20, 22]]
  return {
    group: q.get('group'), person: q.get('person'),
    provinces: rows.map(([name, qty, base]) => ({ name, qty, base: planned ? null : base })),
  }
}
