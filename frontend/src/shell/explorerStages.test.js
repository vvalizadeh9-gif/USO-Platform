import { expect, it } from 'vitest'
import { explorerSideBar } from './explorerStages'

const at = (path, search = '') => explorerSideBar({ id: 'explorer' }, path, search)
const route = ({ app }, id) => app.pages.find((page) => page.id === id).route

it('a stage keeps the other filters, and All sites takes only the stage away', () => {
  const bar = at('/explorer', '?province=3&stage=assigned')
  expect(bar.page.id).toBe('assigned')
  expect(route(bar, 'acceptance')).toBe('/explorer?province=3&stage=acceptance')
  expect(route(bar, 'all')).toBe('/explorer?province=3')
})

it('the list without a stage is All sites, and a site page has no open line', () => {
  expect(at('/explorer').page.label).toBe('All sites')
  expect(at('/explorer/sites/7', '?view=history').page).toBeUndefined()
})
