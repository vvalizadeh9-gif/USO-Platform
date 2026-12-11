// UEP-38 at the two office resolutions: every changed screen has no WCAG 2.2 AA
// violations, the page never scrolls, and the Insights rail is never cut off.
//
// Screenshots for the PR are taken when SCREENSHOTS is set.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import * as F from './fixtures.js'
import { HOME_ROLES, serveHome } from './homeRoles.js'
import { signIn } from './mockApi.js'

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1366, height: 768 },
]
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const [, CONTRACTOR] = HOME_ROLES.find(([name]) => name === 'contractor')

const BANDS = [['d_1w', '1W'], ['d_2w', '2W'], ['d_3w', '3W'], ['d_1m', '1M'], ['d_2m', '2M'],
  ['d_3m', '3M'], ['d_gt3m', '> 3M']]
const OWN = {
  '/drive-test/overview': {
    ...F.dtOverview,
    total_assigned: 412, total_dt_done: 268, total_pending: 144,
    by_province: ['تهران', 'فارس', 'کرمان', 'یزد'].map((name, i) => ({
      province_id: i + 1, name, assigned: 160 - i * 30, dt_done: 100 - i * 20, pending: 60 - i * 10,
    })),
    by_duration: BANDS.map(([key, name], i) => ({ key, name, value: [40, 62, 51, 38, 44, 21, 12][i] })),
    no_assignment_date: 3, no_dt_date: 0,
  },
  '/drive-test/flow': { ...F.dtFlow, basis: 'assigned' },
  '/drive-test/trend': {
    ...F.dtTrend,
    latest_flows: { ...F.dtTrend.latest_flows, new_assignments: 64, moved_away: 0 },
  },
  '/acceptance/overview': {
    ...F.accOverview, kpis: { ...F.accOverview.kpis, in_acceptance: 4437 },
  },
}

const json = (body) => (route) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

async function asContractor(page) {
  await signIn(page, CONTRACTOR)
  await serveHome(page, HOME_ROLES.find(([name]) => name === 'contractor')[2])
  for (const [path, body] of Object.entries(OWN)) {
    await page.route(`**/api/v1${path}*`, json(body))
  }
}

async function settle(page) {
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(900)
}

async function check(page, name, viewport, include = '.uep-shell', skip = []) {
  await settle(page)
  if (process.env.SCREENSHOTS) {
    await page.screenshot({ path: `${process.env.SCREENSHOTS}/uep38-${name}-${viewport.width}.png` })
  }
  const m = await page.evaluate(() => ({
    sh: document.scrollingElement.scrollHeight, h: window.innerHeight,
    sw: document.scrollingElement.scrollWidth, w: window.innerWidth,
    // Nothing may have slid the shell sideways under the rail.
    slid: [...document.querySelectorAll('.uep-shell, .uep-shell-body, .uep-shell-main')]
      .map((el) => el.scrollLeft).filter(Boolean),
    rail: document.querySelector('.uep-rail')?.getBoundingClientRect().left ?? 0,
  }))
  expect.soft(m.sh, `${name} page height`).toBeLessThanOrEqual(m.h)
  expect.soft(m.sw, `${name} page width`).toBeLessThanOrEqual(m.w)
  expect.soft(m.slid, `${name} sideways scroll`).toEqual([])
  expect.soft(m.rail, `${name} rail`).toBeGreaterThanOrEqual(0)
  // Map labels keep their contrast through an SVG halo axe cannot see; see
  // coverageMapBands.test.js for their ink-on-band check.
  const { violations } = await new AxeBuilder({ page }).include(include).exclude('.ins-ml').withTags(TAGS)
    .disableRules(skip).analyze()
  expect.soft(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`),
    `${name} axe`,
  ).toEqual([])
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport })

    test('contractor: Drive test dashboard', async ({ page }) => {
      await asContractor(page)
      await page.goto('/reports/drive-test')
      await expect(page.getByRole('heading', { name: 'Month by month' })).toBeVisible()
      await check(page, 'dt-overview', viewport)
      await page.getByRole('group', { name: 'Views' }).getByRole('button', { name: 'Breakdowns' }).click()
      await expect(page.getByText('By province')).toBeVisible()
      await check(page, 'dt-breakdowns', viewport)
    })

    test('contractor: Acceptance dashboard', async ({ page }) => {
      await asContractor(page)
      await page.goto('/reports/acceptance')
      await expect(page.getByText('In acceptance').first()).toBeVisible()
      await check(page, 'acceptance', viewport)
    })

    test('contractor: Against national and the map', async ({ page }) => {
      await asContractor(page)
      await page.goto('/reports/status?tab=national')
      await expect(page.getByText('Ranked against national')).toBeVisible()
      await check(page, 'area', viewport)
      await page.goto('/reports/map')
      await expect(page.getByTestId('cov-map-ict')).toBeVisible()
      const tabs = page.getByRole('navigation', { name: 'Map' }).getByRole('link')
      const [ict, cra] = [await tabs.nth(0).boundingBox(), await tabs.nth(1).boundingBox()]
      expect(cra.y).toBe(ict.y)
      await check(page, 'map', viewport)
    })

    test('contractor: Home drawer', async ({ page }) => {
      await asContractor(page)
      await page.goto('/')
      await page.locator('[data-queue]').first().click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await check(page, 'home-drawer', viewport, '[role="dialog"]')
    })

    test('Lifecycle gaps drawer never cuts the rail', async ({ page }) => {
      await signIn(page)
      await page.goto('/reports/lifecycle-gaps')
      const before = await page.locator('.uep-rail').boundingBox()
      await page.getByRole('button', { name: /ICT Pending: 1,391 villages/ }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await check(page, 'gaps-drawer', viewport, '[role="dialog"]')
      expect(await page.locator('.uep-rail').boundingBox()).toEqual(before)
    })

    test('Drive test dashboard never cuts the rail', async ({ page }) => {
      await signIn(page)
      await page.goto('/reports/drive-test')
      await expect(page.getByRole('heading', { name: 'Month by month' })).toBeVisible()
      // Layout only: the staff status rows' target size predates UEP-38.
      await check(page, 'pm-dt-overview', viewport, '.uep-shell', ['target-size'])
    })
  })
}
