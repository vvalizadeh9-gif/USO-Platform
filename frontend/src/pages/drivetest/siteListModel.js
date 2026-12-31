// The site list behind a number of the Drive test dashboard: which filters and
// which columns go with which number. The endpoint refuses the other filters.
import { provinceName } from '../../lib/provinceNames'
import { count } from './format'

/** The numbers a list can be opened from, as the page's first filter. The
 * assigned ones are a contractor's own (UEP-38). */
export const FIGURES = {
  onair: 'On air',
  done: 'Drive-tested',
  ongoing: 'Ongoing',
  problematic: 'Problematic',
  not_started: 'Not started',
  remaining: 'Remaining',
  delivered: 'Delivered',
  assigned_all: 'Assigned',
  assigned_done: 'Assigned, drive-tested',
  assigned_pending: 'Assigned, not tested yet',
}
export const isOwnFigure = (bucket) => bucket.startsWith('assigned_')
/** The figures an account may pick. A contractor has no On air: those sites
 * are the ones it holds now. */
export const figuresFor = (isContractor) => (isContractor
  ? { ...FIGURES, onair: 'Assigned now' }
  : Object.fromEntries(Object.entries(FIGURES).filter(([key]) => !isOwnFigure(key))))

const PLACE = ['province_id', 'contractor_id']
const FILTERS_FOR_BUCKET = {
  onair: PLACE,
  done: PLACE,
  ongoing: [...PLACE, 'age_band', 'stage'],
  problematic: [...PLACE, 'category', 'age_band', 'overdue'],
  remaining: PLACE,
  delivered: PLACE,
  assigned_all: ['province_id'],
  assigned_done: ['province_id', 'age_band'],
  assigned_pending: ['province_id'],
}
export const filtersFor = (bucket) => FILTERS_FOR_BUCKET[bucket] ?? []

/** The filters that go away with a figure they do not belong to. */
export const FIGURE_FILTERS = ['category', 'age_band', 'stage', 'overdue']

/** Everything the page keeps in the address. */
export const FILTER_PARAMS = ['bucket', 'q', 'category', 'age_band', 'stage', 'contractor_id', 'province_id', 'year', 'month', 'overdue', 'owner_role_id', 'sort']

/** One parameter, two clocks: an ongoing site waits, a problematic one is stuck. */
export const ageName = (bucket) => ({ problematic: 'Stuck for', assigned_done: 'Time to test' })[bucket] ?? 'Waiting'

const FIX_HINT = 'Days since the current fix opened. A re-routed fix restarts its clock.'
const NO_FIX = 'Flagged by CPM import; no in-app fix to date from.'

/** key: what the endpoint sorts by, or the field for a column that has no order. */
const ALL = {
  villages: { key: 'villages', label: 'Villages', sortable: false, fa: true },
  province: { key: 'province', label: 'Province', of: (row) => provinceName(row.province) },
  contractor: { key: 'contractor', label: 'Contractor', fa: true },
  stage: { key: 'current_stage', label: 'Stage' },
  launch: { key: 'launch_date', label: 'On air since' },
  sinceLaunch: { key: 'days_since_launch', label: 'Days on air', days: true },
  assigned: { key: 'assignment_date', label: 'Assigned on', sortable: false },
  sinceAssigned: { key: 'days_since_assignment', label: 'Days assigned', days: true },
  waiting: { key: 'age_band', label: 'Waiting', sortable: false },
  problemDays: { key: 'days_problematic', label: 'Stuck for', days: true },
  // One clock: how long it is stuck, red once it is late.
  stuck: { key: 'days_problematic', label: 'Stuck for', days: true, badWhen: (row) => row.max_days_late > 0 },
  problem: { key: 'problem_categories', label: 'Problem', sortable: false },
  owner: { key: 'fix_owners', label: 'Fix owner', sortable: false },
  fixDays: { key: 'oldest_open_fix_days', label: 'Fix open', days: true, hint: FIX_HINT, none: NO_FIX },
  late: { key: 'max_days_late', label: 'Late', days: true, bad: true },
  round: { key: 'hc_round', label: 'HC round', number: true },
  tested: { key: 'dt_execution_date', label: 'Tested on' },
  accepted: { key: 'dt_approved_at', label: 'Accepted on' },
  evidence: { key: 'dt_evidence_count', label: 'Files', number: true },
}
const START = ['villages', 'province', 'contractor']
const TESTED = [...START, 'launch', 'tested', 'accepted', 'round', 'evidence']
const MIXED = [...START, 'stage', 'launch', 'sinceLaunch', 'tested']
const COLUMNS_FOR_BUCKET = {
  done: TESTED,
  delivered: TESTED,
  assigned_done: TESTED,
  problematic: [...START, 'problem', 'owner', 'stuck'],
  ongoing: [...START, 'stage', 'launch', 'sinceLaunch', 'waiting', 'round'],
}

/** A contractor counts from the assignment, not from on air. */
const OWN_COLUMN = { launch: 'assigned', sinceLaunch: 'sinceAssigned' }

/** The columns that say something for this figure; the export has all of them. */
export const columnsFor = (bucket, isContractor = false) => (COLUMNS_FOR_BUCKET[bucket] ?? MIXED)
  .map((name) => ALL[(isContractor && OWN_COLUMN[name]) || name])

/** A dash, never a zero: "no open fix" is not "open for 0 days". */
export function cellText(column, row) {
  const value = column.of ? column.of(row) : row[column.key]
  if (value == null || value === '' || value === 0) return '—'
  if (Array.isArray(value)) return value.join(', ') || '—'
  return column.days ? `${count(value)} ${value === 1 ? 'day' : 'days'}` : String(value)
}
