// UEP-39: the contractor's own monthly plan (GET /pip/my), one answer per
// stream, for the month asked. `plans` gives each stream's status. The running
// month is آذر ۱۴۰۵, with approved numbers, so the revision link shows.
const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند']
const RUNNING = 9
const name = (month) => ({ shamsi_year: 1405, shamsi_month: month, shamsi_month_name: MONTHS[month - 1], label: `${MONTHS[month - 1]} 1405` })

// base, carried, PIP and delivered for تیر … آذر.
const STANDING = {
  DT: [[12, 40, 0], [18, 40, 22], [26, null, 9], [30, 25, 27], [24, 20, 14], [34, 30, 24]],
  ACCEPTANCE: [[61, null, 4], [66, 12, 12], [70, 15, 11], [82, 18, 19], [90, 20, 14], [97, 22, 9]],
  ICT: [[61, null, 6], [66, 14, 15], [70, 18, 12], [82, 20, 21], [90, 24, 20], [97, 25, 13]],
  CRA: [[61, null, 5], [66, 12, 9], [70, 15, 13], [82, 18, 16], [90, 22, 18], [97, 22, 12]],
}

const DEFAULT = {
  DT: { status: null, committed_count: null },
  ACCEPTANCE: { status: 'Draft', committed_count: 18 },
  ICT: { status: 'Submitted', committed_count: 30 },
  CRA: {
    status: 'Returned', committed_count: 60, returned_by: 'Ali Karimi',
    return_comment: 'در ماه گذشته ۱۸ روستا تحویل شد؛ لطفاً عددی نزدیک‌تر به ۳۰ ارسال کنید.',
  },
}

export const ALL = (over) => Object.fromEntries(Object.keys(DEFAULT).map((k) => [k, over]))

export const pipRevisions = (url) => ({
  contractor_id: 1, contractor_name: 'پیشرو فن', stream: new URL(url).searchParams.get('stream'),
  ...name(Number(new URL(url).searchParams.get('month'))), revisions: [],
})

export function pipMy(url, plans = DEFAULT) {
  const params = new URL(url).searchParams
  const stream = params.get('stream') || 'DT'
  const month = Number(params.get('month'))
  const figures = STANDING[stream]
  const [assignment, pip, delivered] = figures.at(-1)
  const own = month === RUNNING
    ? { status: 'Approved', committed_count: pip, in_force_count: pip, in_force_version: 1, revision_open: true }
    : plans[stream]
  return {
    ...name(month), contractor_name: 'پیشرو فن', plan: null, previous_month_committed: 30, open_assignments: 12,
    planning: {
      ...name(month), version: 1, return_comment: null, returned_by: null, deadline_shamsi: '1405/10/03',
      deadline_passed: false, is_late: false, days_remaining: 21, ...own,
    },
    current_month: { ...name(RUNNING), assignment, carried_in: assignment - 10, newly_assigned: 10, pip, delivered, pace_pct: 70 },
    history: figures.map(([base, target, done], i) => ({
      ...name(RUNNING - 5 + i), assignment: base, pip: target, delivered: done, in_progress: i === 5,
    })),
  }
}
