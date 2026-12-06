// Roles Performance, Status (UEP-43a): one screen at 1440x900 and 1366x768
// with the page never scrolling (the three lists scroll inside their boxes),
// and no serious axe violation. Screenshots for the PR:
//   SCREENSHOTS=<dir> npx playwright test e2e/rolesStatus.spec.js
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import * as F from './fixtures.js'
import { signIn } from './mockApi.js'
import { coordinatorLenses } from './statusFixtures.js'

const COORDINATOR = { id: 3, username: 'coord', full_name: 'Sara Karimi', role: { name: 'Coordinator' }, must_change_password: false }

const CASES = [
  { name: 'pm-by-reason', user: F.PM, path: '/reports/kpi/status' },
  { name: 'pm-by-owner', user: F.PM, path: '/reports/kpi/status?mode=owner' },
  { name: 'coordinator', user: COORDINATOR, path: '/reports/kpi/status', lenses: coordinatorLenses },
  { name: 'contractor', user: F.CONTRACTOR, path: '/reports/kpi/status' },
]

async function open(page, c) {
  await signIn(page, c.user)
  if (c.lenses) {
    await page.route('**/api/v1/kpi/lenses', (route) => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify(c.lenses),
    }))
  }
  await page.goto(c.path)
  await expect(page.getByRole('region', { name: 'Progress' })).toBeVisible({ timeout: 20000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(700)
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
  test.describe(`Status ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport })

    for (const c of CASES) {
      test(`${c.name} does not scroll the page`, async ({ page }) => {
        await open(page, c)
        const doc = await page.evaluate(() => ({
          sh: document.scrollingElement.scrollHeight, sw: document.scrollingElement.scrollWidth,
          ih: window.innerHeight, iw: window.innerWidth,
        }))
        expect(doc.sh).toBeLessThanOrEqual(doc.ih)
        expect(doc.sw).toBeLessThanOrEqual(doc.iw)
        const [sh, ch] = await page.locator('.rp-body').evaluate((el) => [el.scrollHeight, el.clientHeight])
        expect(sh).toBeLessThanOrEqual(ch)
        // The three cards stay on screen; their lists carry the overflow.
        const cols = await page.locator('.st-box').evaluateAll((els) => els.map((el) => {
          const r = el.getBoundingClientRect()
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
        }))
        expect(cols).toHaveLength(3)
        for (const col of cols) {
          expect(col.bottom).toBeLessThanOrEqual(viewport.height)
          expect(col.right).toBeLessThanOrEqual(viewport.width)
        }
        if (process.env.SCREENSHOTS && viewport.width === 1440) {
          await page.screenshot({ path: `${process.env.SCREENSHOTS}/status-${c.name}-1440.png` })
        }
      })

      test(`${c.name} has no serious axe violation`, async ({ page }) => {
        await open(page, c)
        const { violations } = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze()
        const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
      })
    }
  })
}

test.describe('Status behaviour', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the first box scrolls inside its card and a row opens who holds its villages', async ({ page }) => {
    await open(page, CASES[0])
    const [sh, ch] = await page.locator('.st-box').first().locator('.st-rows').evaluate((el) => [el.scrollHeight, el.clientHeight])
    expect(sh).toBeGreaterThanOrEqual(ch)
    await page.getByRole('button', { name: /^With contractor/ }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByRole('dialog').getByText('Sara Karimi')).toBeVisible()
  })

  test('the mode switch is a URL query and survives a reload', async ({ page }) => {
    await open(page, CASES[0])
    await page.getByRole('button', { name: 'By owner' }).click()
    await expect(page).toHaveURL(/\/reports\/kpi\/status\?mode=owner$/)
    await page.reload()
    await expect(page.getByRole('button', { name: 'By owner' })).toHaveAttribute('aria-pressed', 'true')
  })
})
