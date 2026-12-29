import { expect, it } from 'vitest'
import { linesOf } from './siteLines'

it('reads one site on each line, however the list was copied', () => {
  expect(linesOf('S1300-New site\n\n  S1301-Upgrade  \r\nS1302')).toEqual(['S1300-New site', 'S1301-Upgrade', 'S1302'])
  expect(linesOf('S1300-New site, S1301-Upgrade; S1302-New site، S1303')).toHaveLength(4)
})

it('joins two columns of Excel, and leaves out their header', () => {
  expect(linesOf('Site ID\tSite type\nS1300\tNew site\n S1301 \t Upgrade \t')).toEqual(['S1300-New site', 'S1301-Upgrade'])
})
