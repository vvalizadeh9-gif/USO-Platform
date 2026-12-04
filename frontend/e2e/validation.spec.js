// ICT validation (UEP-32 §4), against the fixture API: a coordinator works
// the village inbox -- a whole letter confirmed with its checkbox, one
// village returned with a reason, one Undo -- reads the letter and its Excel
// attachment on the right, opens full screen, and the page fits the office
// screens with no scroll and no axe violations.
//
// The contractor's side of a return is covered by the backend tests: the
// fixture API does not keep state.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { PM } from './fixtures.js'
import { signIn } from './mockApi.js'
import { LONGEST_NAME } from './validationFixtures.js'

const COORDINATOR = { ...PM, username: 'coordinator', role: { ...PM.role, name: 'Coordinator' } }
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

async function open(page, authority = 'ICT') {
  await signIn(page, COORDINATOR)
  await page.goto(`/validation/${authority.toLowerCase()}`)
  await expect(page.getByRole('heading', { level: 1, name: `${authority} validation` })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Select letter 9870' })).toBeVisible()
}

function reviews(page) {
  const bodies = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/acceptance/letters/review')) bodies.push(request.postDataJSON())
  })
  return bodies
}

async function axe(page) {
  await page.waitForTimeout(500)
  const { violations } = await new AxeBuilder({ page }).include('.vx-page').withTags(TAGS).analyze()
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`)
}

test('a coordinator confirms a letter, returns a village and undoes one', async ({ page }) => {
  await page.clock.install()
  const sent = reviews(page)
  await open(page)
  await expect(page.locator('.vx-scope')).toContainText('کرمان · یزد')

  await page.getByRole('checkbox', { name: 'Select letter 9870' }).check()
  await expect(page.getByRole('button', { name: /^Confirm selected/ })).toBeVisible()
  await expect(page.locator('.vx-foot')).toContainText('14 selected')
  await page.keyboard.press('c')
  await page.clock.runFor(6500)
  await expect.poll(() => sent.length).toBe(1)
  expect(sent[0]).toMatchObject({ authority: 'ICT', decision: 'confirm' })
  expect(sent[0].items).toHaveLength(14)

  await page.getByRole('button', { name: 'Return KR-3000-V1' }).click()
  const panel = page.getByRole('form', { name: 'Return villages' })
  await panel.getByRole('combobox', { name: /Return reason/ }).selectOption('Wrong attachment')
  await panel.getByRole('button', { name: 'Return 1' }).click()
  await page.clock.runFor(6500)
  await expect.poll(() => sent.length).toBe(2)
  expect(sent[1]).toMatchObject({ decision: 'return', shared_reason: 'Wrong attachment' })

  await page.getByRole('button', { name: 'Confirm KR-3001-V1' }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.clock.runFor(6500)
  expect(sent).toHaveLength(2)
})

test('the letter and its Excel attachment read on the right; full screen closes on Esc', async ({ page }) => {
  await open(page)
  const viewer = page.getByRole('region', { name: 'Letter 9870' })
  await expect(viewer.locator('iframe')).toHaveAttribute('src', /#page=1&view=FitH$/)
  await viewer.getByRole('tab', { name: /xlsx/ }).click()
  await expect(viewer.getByRole('columnheader', { name: 'A' })).toBeVisible()
  await page.getByRole('button', { name: 'Letter ۹۹۴۱' }).click()
  await expect(page.getByRole('region', { name: 'Letter 9941' }).getByRole('tab', { name: /xlsx/ })).toHaveCount(0)
  const full = page.getByRole('button', { name: 'Full screen' })
  await full.click()
  await expect(page.getByRole('dialog', { name: /full screen/ })).toBeVisible()
  expect(await axe(page)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(full).toBeFocused()
})

for (const authority of ['ICT', 'CRA']) test(`no WCAG 2.2 AA violations in the ${authority} inbox and the return panel`, async ({ page }) => {
  await open(page, authority)
  expect(await axe(page)).toEqual([])
  await page.getByRole('checkbox', { name: 'Select letter 9941' }).check()
  await page.getByRole('button', { name: 'Return selected' }).click()
  await expect(page.getByRole('form', { name: 'Return villages' })).toBeVisible()
  expect(await axe(page)).toEqual([])
})

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1366, height: 768 },
  { width: 1280, height: 720 },
]) {
  test(`no page scroll at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await open(page)
    await page.waitForLoadState('networkidle')
    const scroll = await page.evaluate(() => ({
      page: document.scrollingElement.scrollHeight - window.innerHeight,
      width: document.scrollingElement.scrollWidth - window.innerWidth,
    }))
    expect(scroll.page).toBeLessThanOrEqual(0)
    expect(scroll.width).toBeLessThanOrEqual(0)
    const body = await page.locator('.page-body').evaluate((el) => [el.scrollHeight, el.clientHeight])
    expect(body[0]).toBeLessThanOrEqual(body[1])
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/validation-${viewport.width}.png` })
  })
}

for (const width of [1440, 1366]) {
  test(`every village name shows in full at ${width} with the letter shown`, async ({ page }) => {
    await page.setViewportSize({ width, height: 768 })
    await open(page)
    const name = page.getByText(LONGEST_NAME)
    await expect(name).toBeVisible()
    await expect(page.getByRole('region', { name: 'Letter 9870' })).toBeVisible()
    const cut = await page.locator('.vx-name').evaluateAll((els) => els.filter((el) => {
      const cell = el.closest('td').getBoundingClientRect()
      const text = document.createRange()
      text.selectNodeContents(el)
      const box = text.getBoundingClientRect()
      return box.left < cell.left - 1 || box.right > cell.right + 1 || getComputedStyle(el).textOverflow === 'ellipsis'
    }).length)
    expect(cut).toBe(0)
    const scroll = await page.locator('.vx-scroll').evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(scroll).toBeLessThanOrEqual(0)
    // Every control on the row is at least 32px high.
    const small = await page.locator('.vx-row').first().locator('button, select').evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().height < 32).map((el) => el.className))
    expect(small).toEqual([])
  })
}

test('Hide letter gives the list the width, and is remembered after a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await open(page)
  const list = page.getByRole('region', { name: 'Villages' })
  const before = (await list.boundingBox()).width
  await page.getByRole('button', { name: 'Hide letter' }).click()
  expect((await list.boundingBox()).width).toBeGreaterThan(before * 1.5)
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/validation-hidden.png` })
  await page.reload()
  await expect(page.getByRole('button', { name: 'Show letter' })).toBeVisible()
  await page.getByRole('button', { name: 'Show letter' }).click()
  await expect(page.getByRole('region', { name: 'Letter 9870' })).toBeVisible()
  await page.getByRole('checkbox', { name: 'Select letter 9941' }).check()
  await page.getByRole('tab', { name: /xlsx/ }).first().click()
  await page.waitForTimeout(400)
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/validation-selected.png` })
})
