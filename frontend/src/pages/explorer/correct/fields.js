// Correct record: every value that can be corrected, by part. `from` says who
// gives it: UEP's own work, or the CPM file.
export const TECHS = ['2G', '3G', '4G']
export const DT_RESULTS = ['Not started', 'Ongoing', 'Done', 'Problematic']
export const RESULTS = ['Approved', 'Rejected', 'Waiting']
export const PARTS = [
  { value: 'site', label: 'Site' }, { value: 'village', label: 'Villages' },
  { value: 'dt', label: 'Drive test' }, { value: 'ict', label: 'ICT' }, { value: 'cra', label: 'CRA' },
]
/** Why records are put right most often, ready to press. */
export const REASONS = ['Wrong in the CPM file', 'Typing mistake', 'New letter']
export const AUTHORITIES = ['ict', 'cra']

/** kind: pick | text | date | techs | number. bulk: also for many sites together. */
export const SITE_FIELDS = [
  { key: 'province', label: 'Province', kind: 'pick', list: 'provinces' },
  { key: 'county', label: 'County', kind: 'text' },
  { key: 'technology', label: 'Technology', kind: 'techs', wide: true, bulk: true },
  { key: 'on_air', label: 'On air date', kind: 'date', bulk: true },
  { key: 'site_contractor', label: 'Site contractor', kind: 'pick', list: 'site_contractors', bulk: true },
  { key: 'stage', label: 'Last stage in CPM', kind: 'pick', list: 'stages', bulk: true },
  { key: 'power', label: 'Power', kind: 'pick', list: 'power', bulk: true },
  { key: 'project', label: 'Project', kind: 'text', bulk: true },
  { key: 'equipment', label: 'Equipment', kind: 'text', bulk: true },
  { key: 'letter_no', label: 'Referral letter', kind: 'text', bulk: true },
  { key: 'letter_date', label: 'Referral date', kind: 'date', bulk: true },
  { key: 'lat', label: 'Site latitude', kind: 'number' },
  { key: 'lng', label: 'Site longitude', kind: 'number' },
]
export const VILLAGE_FIELDS = [
  { key: 'name', label: 'Village name', kind: 'text', wide: true },
  { key: 'county', label: 'County', kind: 'text' },
  { key: 'district', label: 'District', kind: 'text' },
  { key: 'rural', label: 'Rural district', kind: 'text' },
  { key: 'households', label: 'Households', kind: 'number' },
  { key: 'population', label: 'Population', kind: 'number' },
  { key: 'lat', label: 'Latitude', kind: 'number' },
  { key: 'lng', label: 'Longitude', kind: 'number' },
]
export const DT_NAMES = { contractor: 'DT contractor', assigned: 'Assigned on', result: 'Drive test', date: 'Drive test date', category: 'Problem' }
