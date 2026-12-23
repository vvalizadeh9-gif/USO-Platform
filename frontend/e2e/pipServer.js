// The PIP of a month on a pretend server (GET /pip/board and its POSTs), with
// the workflow's own rules: everybody who signs in on the same `pipBoard()`
// sees what the others did.
import { currentShamsiPeriod } from '../src/lib/shamsi.js'

const KEYS = ['DT', 'ICT', 'CRA']
const COORDINATORS = [[21, 'Sara Ahmadi', 'Tehran', 1], [22, 'Reza Moradi', 'Isfahan', 0.8], [23, 'Neda Karimi', 'Shiraz', 0.7], [24, 'Omid Rahimi', 'Tabriz', 0.6]]
const CONTRACTORS = ['پیشرو فن', 'ارتباط گستر', 'نوآوران شبکه', 'پارس تل', 'آریا موج', 'راه ارتباط']
const USUAL = { DT: 30, ICT: 20, CRA: 24 }

export function pipBoard() {
  const running = currentShamsiPeriod()
  const facts = (share, over) => Object.fromEntries(KEYS.map((k) => {
    const usual = Math.round(USUAL[k] * share)
    return [k, { pip: null, status: null, asked: null, comment: null, start: usual, holds: usual * 4, usual, done: 0, ...over?.(usual, k) }]
  }))
  // The running month: the second coordinator is behind on drive tests.
  const past = (at) => (usual, k) => ({ pip: usual, status: at.staff ? 'Approved' : null, done: Math.round(usual * (at.i === 1 && k === 'DT' ? 0.05 : 0.55)) })
  const month = (over = () => undefined) => ({
    coordinators: COORDINATORS.map(([id, name, region, share], i) => ({ id, name, regions: [region], streams: facts(share, over({ staff: true, i })) })),
    contractors: CONTRACTORS.map((name, i) => ({ id: i + 1, name, streams: facts(0.6 - i * 0.05, over({ staff: false, i })) })),
  })
  const now = { ...month(past), assigned: true, day: 15, days: 30 }
  const next = { ...month(), assigned: false, day: null, days: 30 }
  const calls = []

  const find = ({ side, id, stream }) => next[`${side}s`].find((r) => r.id === id).streams[stream]
  const DO = {
    target: (body, user) => KEYS.forEach((k) => Object.assign(find({ side: 'contractor', id: user.contractor_id ?? 1, stream: k }), { asked: body[k], start: body[k] })),
    assign: ({ numbers }) => { next.assigned = true; numbers.forEach((n) => Object.assign(find(n), { pip: n.count, status: n.side === 'coordinator' ? 'Assigned' : null })) },
    decide: ({ numbers }) => numbers.forEach((n) => Object.assign(find(n), { pip: n.count, status: n.side === 'coordinator' ? 'Approved' : null })),
    answer: ({ answers }, user) => answers.forEach((a) => Object.assign(find({ side: 'coordinator', id: user.id, stream: a.stream }), a.comment ? { status: 'Commented', asked: a.count, comment: a.comment } : { status: 'Confirmed' })),
    remind: () => {},
  }
  const read = (url, user) => {
    const params = new URL(url).searchParams
    const isNow = Number(params.get('month')) === running.month && Number(params.get('year')) === running.year
    const board = { shamsi_year: Number(params.get('year')), shamsi_month: Number(params.get('month')), ...(isNow ? now : next) }
    return user.role.name === 'Contractor' ? { ...board, coordinators: [], contractors: board.contractors.slice(0, 1) } : board
  }
  /** Serve this board to a page that `signIn` has signed in. */
  const serve = (page, user) => page.route('**/api/v1/pip/{board,target,assign,decide,answer,remind}*', async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    if (request.method() === 'GET') return route.fulfill({ json: read(request.url(), user) })
    const { year: _year, month: _month, ...body } = request.postDataJSON()
    const what = pathname.split('/').pop()
    calls.push([what, body])
    DO[what](body, user)
    return route.fulfill({ status: 204 })
  })
  return { read, serve, calls }
}
