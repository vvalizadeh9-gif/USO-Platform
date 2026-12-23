// UEP-25 in a real browser: feature access read from GET /me/access, and a new
// role signing in.
//
//   npx playwright test e2e/featureAccess.spec.js
import { expect, test } from '@playwright/test'
import { CONTRACTOR } from './fixtures.js'
import { seededAccess, signIn } from './mockApi.js'

/** The Apps list on Home, which has no side bar and no launcher (UEP-73). */
const homeAppNames = (page) =>
  page.getByRole('complementary', { name: 'Apps' }).locator('.uh-app-name').allTextContents()

async function launcherNames(page) {
  await page.getByRole('button', { name: 'App launcher' }).click()
  const names = await page.getByRole('dialog', { name: 'Apps' }).locator('.uep-launcher-tile > span:last-child').allTextContents()
  await page.keyboard.press('Escape')
  return names
}

const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

test('Admin grants Explorer to a contractor: it appears after a reload', async ({ page }) => {
  const base = seededAccess('Contractor')
  const without = { ...base, features: { ...base.features } }
  delete without.features.explorer
  let current = without
  await signIn(page, CONTRACTOR)
  await page.route('**/api/v1/me/access', (route) => route.fulfill(json(current)))

  await page.goto('/home')
  await expect(page.getByRole('complementary', { name: 'Apps' })).toBeVisible()
  expect(await homeAppNames(page)).not.toContain('Explorer')
  await page.goto('/explorer')
  await expect(page.getByText("It isn't part of your role in UEP.")).toBeVisible()

  // The Admin saves an exception: Explorer (View), with a reason.
  current = { ...base, features: { ...base.features, explorer: 'view' }, exceptions: ['explorer'] }
  await page.goto('/home')
  await page.reload()
  await expect.poll(() => homeAppNames(page)).toContain('Explorer')
  await page.goto('/explorer')
  await expect(page.getByText("It isn't part of your role in UEP.")).toHaveCount(0)
})

test('a CPO made from Viewer signs in to its landing with exactly its features', async ({ page }) => {
  const viewer = seededAccess('Viewer')
  const cpo = {
    id: 21, username: 'cpo', full_name: 'Chief Product Officer', role: { name: 'CPO' }, must_change_password: false,
    access: {
      ...viewer, role: 'CPO', landing: '/explorer',
      features: { explorer: 'view', roles_performance: 'view', lifecycle_gaps: 'view' },
      hidden_in_menus: [],
    },
  }
  await page.setViewportSize({ width: 1366, height: 768 })
  await signIn(page, cpo)
  await page.goto('/')
  await expect(page).toHaveURL(/\/explorer$/)
  await page.goto('/admin/activity')
  expect(await launcherNames(page)).toEqual(['Home', 'Explorer', 'Insights'])
  await expect(page.getByText("It isn't part of your role in UEP.")).toBeVisible()
})
