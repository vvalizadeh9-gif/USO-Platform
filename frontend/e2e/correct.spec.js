// Correct record (UEP-110) in a real browser: a letter's files and the SSV
// reports are corrected, on a small and a large screen, and axe finds nothing.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { signIn } from './mockApi.js'

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const PDF = { name: 'new-letter.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') }

async function openPanel(page) {
  await signIn(page)
  await page.route('**/api/v1/explorer/corrections/files', (route) => route.fulfill({ json: { token: 'held', name: PDF.name, size: 8 } }))
  await page.goto('/explorer/sites/3')
  await page.getByRole('button', { name: 'Correct record' }).click()
  const panel = page.getByRole('dialog', { name: 'Correct record' })
  await expect(panel.getByText('SSV reports')).toBeVisible()
  return panel
}

const wide = (panel) => panel.evaluate((el) => [...el.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > window.innerWidth + 1).length)
const axe = (page) => new AxeBuilder({ page }).include('.is-correct').withTags(TAGS).analyze()
  .then(({ violations }) => violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`))

for (const [name, width, height] of [['laptop', 1280, 720], ['wide screen', 1920, 1080]]) {
  test(`${name}: files are replaced, removed and saved`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const panel = await openPanel(page)
    await panel.getByRole('button', { name: 'Remove ssv-1.zip' }).click()
    await panel.getByRole('button', { name: /^ICT/ }).click()
    await panel.getByRole('checkbox', { name: 'V1' }).click()
    await panel.getByLabel('Replace letter-70.pdf').setInputFiles(PDF)
    await expect(panel.getByRole('list', { name: 'What changes' })).toContainText('new-letter.pdf')
    await expect(panel.locator('.wk-file.is-ready')).toBeVisible()
    await page.waitForTimeout(1000) // the entrance of the new file
    expect(await wide(panel)).toBe(0)
    expect(await axe(page)).toEqual([])
    await panel.getByLabel('Why is it corrected?').fill('The wrong scan')
    const [request] = await Promise.all([
      page.waitForRequest((r) => r.url().endsWith('/explorer/corrections') && r.method() === 'POST'),
      panel.getByRole('button', { name: 'Save correction' }).click(),
    ])
    expect(request.postDataJSON().changes).toMatchObject([
      { part: 'report', village: 1, value: { add: null, remove: true } },
      { part: 'ict', village: 1, value: { files: { remove: [31], add: ['held'] } } },
    ])
    await expect(panel).toBeHidden()
  })
}
