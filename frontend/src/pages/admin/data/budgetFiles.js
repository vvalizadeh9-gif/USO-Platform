const file = (key, name, note, icon, filename) => ({ key, name, note, icon, file: filename, url: `/budget/sources/${key}/template.xlsx` })

/** The four Excel files behind the Budget page (UEP-92). */
export const BUDGET_FILES = Object.freeze([
  file('allocated', 'Allocated budget', 'One amount per year', 'calendar', 'UEP_allocated_budget.xlsx'),
  file('prices', 'Price book', 'One row per resolution, site type and technology', 'table', 'UEP_price_book.xlsx'),
  file('extra', 'Extra costs', 'Access road and power, per site', 'tools', 'UEP_extra_costs.xlsx'),
  file('depreciated', 'ICT depreciated list', 'The sites ICT has depreciated', 'approved', 'UEP_ict_depreciated.xlsx'),
])
