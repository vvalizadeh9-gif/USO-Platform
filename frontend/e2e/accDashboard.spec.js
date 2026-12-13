// The Acceptance dashboard (UEP-46): each stream tab fits one screen at
// 1440x900 and 1366x768 in both themes with no console errors, and carries
// no serious accessibility violation. Set SCREENSHOTS=<dir> to capture.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { signIn } from './mockApi.js'

const TABS = [
  { name: 'Fully-accepted', path: '/reports/acceptance' },
  { name: 'ICT', path: '/reports/acceptance?tab=ict' },
  { name: 'CRA', path: '/reports/acceptance?tab=cra' },
]

async function open(page, path, errors = []) {
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await signIn(page)
  await page.goto(path)
  await expect(page.getByRole('heading', { name: 'Month by month' })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(900)
}

async function fits(page) {
  const doc = await page.evaluate(() => ({
    sh: document.scrollingElement.scrollHeight, sw: document.scrollingElement.scrollWidth,
    ih: window.innerHeight, iw: window.innerWidth,
  }))
  expect(doc.sh).toBeLessThanOrEqual(doc.ih)
  expect(doc.sw).toBeLessThanOrEqual(doc.iw)
  const [sh, ch] = await page.locator('.dtx').evaluate((el) => [el.scrollHeight, el.clientHeight])
  expect(sh).toBeLessThanOrEqual(ch)
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
  test.describe(`Acceptance dashboard ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport })
    for (const tab of TABS) {
      test(`${tab.name} fits one screen in both themes`, async ({ page }) => {
        const errors = []
        await open(page, tab.path, errors)
        await fits(page)
        const shot = (theme) => process.env.SCREENSHOTS && page.screenshot({ path: `${process.env.SCREENSHOTS}/acc-${tab.name}-${theme}-${viewport.width}.png` })
        await shot('light')
        // UEP-49: the open rail's Light | Dark switch, or the collapsed rail's button.
        await page.getByRole('group', { name: 'Theme' }).getByRole('button', { pressed: false })
          .or(page.getByRole('button', { name: /Switch to (dark|light) theme/ })).click()
        await page.waitForTimeout(400)
        await fits(page)
        await shot('dark')
        expect(errors).toEqual([])
      })
    }
  })
}

test.describe('Acceptance dashboard panel and accessibility', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a tile opens the panel, Esc closes it and returns focus', async ({ page }) => {
    await open(page, TABS[0].path)
    const tile = page.getByTestId('tile-remaining')
    await tile.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('By province')).toBeVisible()
    await page.waitForTimeout(400)
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/acc-panel-1440.png` })
    await page.keyboard.press('Escape')
    await expect(tile).toBeFocused()
  })

  test('has no serious axe violations', async ({ page }) => {
    await open(page, TABS[1].path)
    const { violations } = await new AxeBuilder({ page }).include('.dtx').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
    const serious = violations.filter((v) => ['serious', 'critical'].includes(v.impact))
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
  })
})
