/** Days within which a drive test not yet late is due soon. */
export const SOON_DAYS = 2

/** Whole days left on the drive-test SLA, negative when late; null without one. */
export const daysLeft = (row) => (row.sla_days == null || row.days_since_assigned == null ? null : row.sla_days - row.days_since_assigned)
