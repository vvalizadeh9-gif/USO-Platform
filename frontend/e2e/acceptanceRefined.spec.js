// UEP-32: axe (WCAG 2.2 AA) on ICT filing, CRA filing and Fill by letter,
// including the panel's rejection box and letter row once they appear.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { signIn } from './mockApi.js'

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

async function axe(page) {
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(700)
  const { violations } = await new AxeBuilder({ page }).include('.fr-page').withTags(TAGS).analyze()
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`)
}

test.use({ viewport: { width: 1440, height: 900 } })

for (const [name, path] of [['ICT filing', '/filing/ict'], ['CRA filing', '/filing/cra']]) {
  test(`${name} has no WCAG 2.2 AA violations, with the rejection box and letter row open`, async ({ page }) => {
    await signIn(page)
    await page.goto(path)
    await expect(page.getByRole('heading', { name })).toBeVisible()
    expect(await axe(page)).toEqual([])
    const panel = page.getByRole('region', { name: 'Filling panel' })
    await panel.getByRole('button', { name: 'All approved' }).click()
    await panel.getByRole('group', { name: '3G result' }).getByRole('button', { name: /Rejected/ }).click()
    await expect(panel.getByText('Letter number')).toBeVisible()
    expect(await axe(page)).toEqual([])
  })
}

test('Fill by letter has no WCAG 2.2 AA violations with villages in the grid', async ({ page }) => {
  await signIn(page)
  await page.goto('/filing/ict/letter')
  await expect(page.getByRole('heading', { name: 'Fill by letter' })).toBeVisible()
  const box = page.getByRole('textbox', { name: 'Village codes and site IDs' })
  await box.fill('SB0404 V-XXX-1')
  await box.press('Enter')
  await page.getByRole('button', { name: /4G rejected/ }).first().click()
  expect(await axe(page)).toEqual([])
})
