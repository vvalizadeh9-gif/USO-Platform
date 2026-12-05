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

// UEP-35: the letter's new states -- every error showing, the calendar open,
// a refused file on its card, and the partial-result question.
test('ICT filing letter states have no WCAG 2.2 AA violations', async ({ page }) => {
  await signIn(page)
  await page.route('**/api/v1/acceptance/scans', (route) => route.fulfill({ json: { scan_id: 's1', filename: 'x' } }))
  await page.goto('/filing/ict')
  const panel = page.getByRole('region', { name: 'Filling panel' })
  await panel.getByRole('button', { name: 'All approved' }).click()
  await panel.getByRole('group', { name: '3G result' }).getByRole('button', { name: /Rejected/ }).click()
  await panel.getByRole('button', { name: /Submit and next/ }).click()
  await expect(panel.getByText('Enter the letter number.')).toBeVisible()
  expect(await axe(page)).toEqual([])
  await panel.getByRole('button', { name: 'Choose date from calendar' }).click()
  await expect(page.getByRole('dialog', { name: 'Choose letter date' })).toBeVisible()
  expect(await axe(page)).toEqual([])
  await page.keyboard.press('Escape')
  await page.locator('input[type=file][accept^=".xls"]').setInputFiles([
    { name: 'notes.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK') },
    { name: 'villages.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK') },
  ])
  await expect(panel.getByText(/Not accepted here/)).toBeVisible()
  expect(await axe(page)).toEqual([])
  await panel.getByRole('button', { name: 'All approved' }).click()
  await panel.getByRole('group', { name: '4G result' }).getByRole('button', { name: /Approved/ }).click()
  await panel.getByRole('textbox', { name: /Letter number/ }).fill('9870')
  await panel.getByRole('textbox', { name: /Letter date/ }).fill('2026-11-20')
  await panel.getByRole('textbox', { name: /Comment/ }).fill('2G and 3G only')
  await panel.getByRole('button', { name: /Submit and next/ }).click()
  await expect(page.getByRole('dialog', { name: 'Submit a partial result?' })).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).include('[role=dialog]').analyze()
  expect(violations.map((v) => v.id)).toEqual([])
})
