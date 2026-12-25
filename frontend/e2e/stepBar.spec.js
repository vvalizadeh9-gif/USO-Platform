// The steps at the top of the Drive test app stand still from page to page.
import { expect, test } from '@playwright/test'
import { signIn } from './mockApi.js'
import { mockSubmissions } from './submissionsFixtures.js'

test('the steps and the bell keep their place, whatever the page loads', async ({ page }) => {
  await page.setViewportSize({ width: 1536, height: 730 })
  await signIn(page)
  await mockSubmissions(page, { role: 'pm' })
  await page.route('**/api/v1/me/notifications/feed*', async (route) => {
    await new Promise((done) => setTimeout(done, 200))
    await route.fulfill({ json: { items: [], unread_count: 3, enabled: true } })
  })
  await page.goto('/health-check?tab=assign')
  const steps = page.getByRole('navigation', { name: 'Steps' }).getByRole('link')
  await expect(page.locator('.ik-top .uep-bell')).toBeVisible()
  await expect(steps).toHaveCount(7)
  await page.evaluate(() => {
    window.places = new Set()
    const look = () => {
      const bar = document.querySelector('.dta-steps')
      if (bar) window.places.add(`${Math.round(bar.getBoundingClientRect().left)} ${Boolean(document.querySelector('.ik-top .uep-bell'))}`)
      requestAnimationFrame(look)
    }
    look()
  })
  for (const i of [1, 2, 3, 4, 5, 6, 0]) {
    await steps.nth(i).click()
    await expect(steps.nth(i)).toHaveAttribute('aria-current', 'page')
    await expect(page.locator('.ik-stage .ik-bones')).toHaveCount(0)
  }
  expect(await page.evaluate(() => [...window.places])).toHaveLength(1)
})
