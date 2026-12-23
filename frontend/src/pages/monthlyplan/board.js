// The PIP board's arithmetic over GET /pip/board.

export const NOTES = {
  coordinator: { title: 'Internal PIP', rows: 'coordinators' },
  contractor: { title: 'Contractor PIP', rows: 'contractors' },
}

/** The sides this reader may see, coordinators first. @param {object} data @param {{ coordinator: string, contractor: string }} notes */
export const groupsOf = (data, notes) => Object.entries(NOTES)
  .map(([side, { title, rows }]) => ({ side, title, note: notes[side], rows: data[rows].map((r) => ({ ...r, small: r.regions?.join(', ') })) }))
  .filter((g) => g.rows.length)

/** Below this share of its PIP a month is on the way to a miss. */
const ON_PACE = 0.95

/** Where the month ends if it goes on like this, and whether that misses the PIP. */
export function paceOf(done, pip, { day, days }) {
  const end = day ? Math.round((done / day) * days) : done
  return { done, pip, end, late: pip != null && end < pip * ON_PACE }
}

/** Every coordinator PIP that has one status: `[{ row, stream, facts }]`. */
export const withStatus = (data, status) => data.coordinators.flatMap((row) => Object.entries(row.streams)
  .filter(([, facts]) => facts.status === status)
  .map(([stream, facts]) => ({ row, stream, facts })))
