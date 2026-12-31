// Submissions (UEP-83) in a real browser: every view at every size, the side
// panels, the calendar of a letter, and who may do what. What the pages do is
// in src/pages/dtapp/submissions/submissions.test.jsx.
import { expect, test } from '@playwright/test'
import { axe, checkPages, expectOneScreen, open } from './dtAppChecks.js'
import { PM } from './fixtures.js'
import { signIn } from './mockApi.js'
import { COORDINATOR, VIEWER, mockSubmissions } from './submissionsFixtures.js'

const as = (role, calls) => (page) => mockSubmissions(page, { role, calls })
const READY = { name: 'Ready', path: '/submissions', title: 'Submissions', setUp: as('pm') }
const SENT = { ...READY, name: 'Batch sent', path: '/submissions/batches/40' }
const CRA_LETTER = 'Add letter, CRA HQ to CRA regions'
const DRAFT = { ...READY, name: 'Batch draft', path: '/submissions/batches/41' }

checkPages([
  READY, SENT, DRAFT,
  { ...READY, name: 'Batches', path: '/submissions?view=batches' },
  { ...READY, name: 'Follow up', path: '/submissions?view=follow-up' },
  { ...READY, name: 'No SSV', path: '/submissions?view=no-ssv' },
  { ...READY, name: 'Your villages', user: COORDINATOR, setUp: as('coordinator') },
])

test.describe('at the smallest screen', () => {
  test.use({ viewport: { width: 1280, height: 585 } })

  test('a draft is sent before its letter has a number', async ({ page }) => {
    const calls = []
    await open(page, { ...DRAFT, setUp: as('pm', calls) })
    await page.getByRole('button', { name: 'Mark batch 41 as sent' }).click()
    const ask = page.getByRole('alertdialog', { name: 'Mark batch 41 as sent?' })
    expect(await axe(page)).toEqual([])
    await ask.getByRole('button', { name: 'Mark as sent' }).click()
    await expect(page.locator('.wk-toast')).toContainText('Batch 41 marked as sent')
    expect(calls).toContain('POST /batches/41/send')
  })

  test('the calendar of a letter by keyboard', async ({ page }) => {
    await open(page, SENT)
    await page.getByRole('button', { name: CRA_LETTER }).click()
    const day = page.getByRole('textbox', { name: 'Letter date' })
    await day.focus()
    await page.keyboard.press('Alt+ArrowDown')
    const calendar = page.getByRole('dialog', { name: 'Letter date' })
    await expect(calendar).toBeInViewport({ ratio: 1 })
    expect(await axe(page)).toEqual([])
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
    await expect(calendar).toBeHidden()
    await expect(day).toHaveValue(/^14\d\d\/\d\d\/\d\d$/)
    await expectOneScreen(page)
  })

  const PANELS = [
    ['Share', SENT, 'Share'], ['a letter', SENT, CRA_LETTER], ['the letter text', DRAFT, 'Text for the letter'],
    ['the import', { ...READY, path: '/submissions?view=batches' }, 'Import past batches'], ['the owner', READY, 'Change'],
  ]
  for (const [name, p, button] of PANELS) {
    test(`the panel of ${name}`, async ({ page }) => {
      await open(page, p)
      const opener = page.getByRole('button', { name: button, exact: true }).first()
      await opener.click()
      const panel = page.getByRole('dialog')
      await expect(panel).toBeVisible()
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(400)
      await expect(panel.locator('footer button').last()).toBeInViewport({ ratio: 1 })
      await expectOneScreen(page)
      expect(await axe(page)).toEqual([])
      await page.keyboard.press('Escape')
      await expect(panel).toBeHidden()
      await expect(opener).toBeFocused()
    })
  }

  test('the calendar in a panel closes alone', async ({ page }) => {
    await open(page, SENT)
    await page.getByRole('button', { name: CRA_LETTER }).click()
    await page.getByRole('button', { name: 'Letter date: open the calendar' }).click()
    const calendar = page.getByRole('dialog', { name: 'Letter date' })
    await expect(calendar).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Escape')
    await expect(calendar).toBeHidden()
    await expect(page.getByRole('button', { name: 'Save' })).toBeVisible()
  })

  test('single villages of a site', async ({ page }) => {
    await open(page, READY)
    await page.getByRole('button', { name: /^Villages of E3402/ }).click()
    await page.getByRole('checkbox', { name: 'Village 374021' }).check()
    expect(await axe(page)).toEqual([])
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: /^Villages of E3402, 1 of 3 chosen/ })).toBeFocused()
    await expect(page.getByRole('button', { name: 'Create batch 41' })).toBeEnabled()
  })
})

test('the link of chosen villages is copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page, SENT)
  await page.getByRole('checkbox', { name: 'Select village 252002' }).check()
  await page.getByRole('region', { name: 'Not in Mojri' }).getByRole('button', { name: 'Share' }).click()
  await page.getByRole('button', { name: 'Copy message' }).click()
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText('Message with the link copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('/api/v1/submissions/packages/mock-token')
})

test('coordinator: own regions, nothing to tick or to send', async ({ page }) => {
  await open(page, { ...READY, user: COORDINATOR, setUp: as('coordinator') })
  await expect(page.getByRole('table', { name: 'Your villages' })).toBeVisible()
  await expect(page.getByRole('checkbox')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /draft/i })).toHaveCount(0)
})

test('viewer: no Submissions (UEP-55)', async ({ page }) => {
  await signIn(page, VIEWER)
  await mockSubmissions(page, { role: 'viewer' })
  await page.goto('/submissions')
  await expect(page.getByRole('heading', { level: 1, name: 'Submissions' })).toHaveCount(0)
})

test('Submissions sits in the side bar of the Drive test app', async ({ page }) => {
  await signIn(page, PM)
  await mockSubmissions(page, { role: 'pm' })
  await page.goto('/submissions')
  await expect(page.getByLabel('Main').getByRole('link', { name: /^Submissions/ })).toHaveAttribute('aria-current', 'page')
})
