// GET /explorer/corrections for the tests: one site with two villages, or more.
const cpm = (value) => ({ value, source: 'cpm' })
const uep = (value) => ({ value, source: 'uep' })
const option = (value) => ({ value, label: value })

export const side = (result = 'Waiting', more = {}) => ({
  techs: { '4G': result }, no: '', date: '', category: '', owner: '', comment: '', files: [], ...more,
})
export const LETTER = { no: 'ICT-70', date: '1405/06/20', files: [{ id: 31, key: 'aaa', name: 'letter-70.pdf', size: 1200 }] }

export const villageOf = (id, more = {}) => ({
  id, code: `V${id}`, report: null, ict: side(), cra: side(),
  info: { name: cpm(`روستای ${id}`), county: cpm('Ahar'), district: cpm(''), rural: cpm(''), households: cpm('20'), population: cpm('90'), lat: cpm('38.1'), lng: cpm('47.2') },
  ...more,
})

export const siteOf = (more = {}) => ({
  id: 7, code: 'W4318', type: 'Greenfield',
  dt: { contractor: cpm('Raad'), assigned: uep('1405/05/01'), result: uep('Done'), date: uep('1405/06/01'), category: uep('') },
  site: {
    province: cpm('آذربایجان شرقی'), county: cpm('Ahar'), technology: cpm(['4G']), on_air: cpm('1405/03/02'), site_contractor: cpm('Builder'),
    stage: cpm('On air'), power: { value: 'Temporary', source: 'corrected', cpm: 'Permanent' }, project: cpm('USO'), equipment: cpm(''),
    letter_no: cpm('12'), letter_date: cpm('1404/02/03'), lat: cpm('38'), lng: cpm('47'),
  },
  villages: [villageOf(1, { ict: side('Approved', LETTER), report: { id: 90, name: 'ssv-1.zip', size: 4000 } }), villageOf(2)],
  ...more,
})

/** Some CPM cells name every company that worked on the site. */
const MANY_COMPANIES = 'NORTH_TOWER_BUILDERS,EASTERN_MODERN_NETWORK,EASTERN_MODERN_NETWORK,SOUTH_POWER_AND_CIVIL,CENTRAL_ENERGY_WORKS_GROUP'

export const LISTS = {
  provinces: [option('آذربایجان شرقی'), option('تهران')], dt_contractors: [option('Raad'), option('Infinitel')], site_contractors: [option('Builder'), option(MANY_COMPANIES)],
  problems: [option('Road blocked')], stages: [option('On air')], power: [option('Permanent'), option('Temporary')],
  owners: [{ value: 'Contractor', label: 'DT contractor' }, { value: 'RAN', label: 'RAN team' }],
  reasons: { ict: [{ label: 'Weak signal', owner: 'RAN' }], cra: [{ label: 'Missing report', owner: 'Contractor' }] },
}

export const correction = (sites = [siteOf()]) => ({ sites, lists: LISTS })
