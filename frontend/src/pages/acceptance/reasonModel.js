// The reason of a rejection and its owner (UEP-82 §1). Every reason brings its
// owner; only the PM and the coordinators may choose another one, and "Other"
// has none, so whoever picks it picks the owner too.

export const CONTRACTOR_ROLE = 'Contractor'
const NONE = { reasons: [], owners: [], can_choose_owner: false }

/**
 * The authority's reasons, ready to ask.
 * @param {typeof NONE | null} data  GET /acceptance/categories
 */
export function reasonBook(data) {
  const { reasons, owners, can_choose_owner: canChoose } = data ?? NONE
  const byCode = new Map(reasons.map((reason) => [reason.code, reason]))
  const names = new Map(owners.map((owner) => [owner.role, owner.name]))
  const ownerFor = (code) => byCode.get(code)?.owner_role ?? ''
  return {
    reasons,
    owners,
    label: (code) => byCode.get(code)?.label ?? '',
    /** The owner that comes with the reason, '' for "Other". */
    ownerFor,
    ownerName: (role) => names.get(role) ?? '',
    mayChooseOwner: (code) => Boolean(code) && (canChoose || !ownerFor(code)),
    /** The words the rule asks for: "Other", or an owner that is not the reason's. */
    needsWords: (code, owner) => Boolean(code) && (!ownerFor(code) || (Boolean(owner) && owner !== ownerFor(code))),
  }
}


/** @param {ReturnType<typeof reasonBook>} book @param {object} row  the village the owner is for */
export const ownerOn = (book, role, row) => (role === CONTRACTOR_ROLE ? row.contractor || 'Contractor' : book.ownerName(role))

/** The owners as choices of a list. */
export const ownerOptions = (book) => book.owners.map(({ role, name }) => ({ value: role, label: name }))
