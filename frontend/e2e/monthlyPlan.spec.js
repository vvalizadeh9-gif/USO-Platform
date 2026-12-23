// The monthly plan in a browser: the whole workflow of a month, one person
// after another on the same server.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { SHAMSI_MONTHS_EN, currentShamsiPeriod, planningPeriod } from '../src/lib/shamsi.js'
import { CONTRACTOR, PM } from './fixtures.js'
import { signIn } from './mockApi.js'
import { pipBoard } from './pipServer.js'

const COORDINATOR = { ...PM, id: 21, username: 'sara', full_name: 'Sara Ahmadi', role: { id: 6, name: 'Coordinator' } }
const NEXT = SHAMSI_MONTHS_EN[planningPeriod().month - 1]
const NOW = SHAMSI_MONTHS_EN[currentShamsiPeriod().month - 1]

/** What is wrong with a page: it scrolls, a word is cut, or axe finds something. */
async function problems(page) {
  await page.waitForTimeout(1300) // the entrance
  const { violations } = await new AxeBuilder({ page }).include('.ik-page').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  const wide = []
  for (const [width, height] of [[1440, 900], [1366, 768], [1280, 585], [390, 844]]) {
    await page.setViewportSize({ width, height })
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/mp-${await page.title()}-${Date.now() % 1e6}-${width}.png` })
    const over = await page.evaluate(() => [document.scrollingElement.scrollWidth - innerWidth, innerWidth > 1000 ? document.scrollingElement.scrollHeight - innerHeight : 0])
    if (Math.max(...over) > 1) wide.push(`${width}: ${over}`)
  }
  await page.setViewportSize({ width: 1366, height: 768 })
  return [...violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`), ...wide]
}

test('a month from the contractor’s target to an approved PIP, and then followed', async ({ browser }) => {
  test.setTimeout(120000)
  const server = pipBoard()
  const enter = async (user, path = '/monthly-plan') => {
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage()
    await signIn(page, user)
    await server.serve(page, user)
    await page.goto(path)
    return page
  }

  // 1. The contractor shares a target. It never sees the Internal PIP.
  const contractor = await enter(CONTRACTOR)
  await expect(contractor.getByRole('heading', { name: `Your target for ${NEXT}` })).toBeVisible({ timeout: 20000 })
  await contractor.getByRole('textbox', { name: 'Your target, Drive tests' }).fill('25')
  expect(await problems(contractor)).toEqual([])
  await contractor.getByRole('button', { name: 'Share my target' }).click()
  await expect(contractor.getByText('The PM now sets your PIP')).toBeVisible()
  await expect(contractor.getByText('Internal PIP')).toHaveCount(0)

  // 2. The PM finds it in the Contractor PIP, changes it, and assigns both.
  const pm = await enter(PM)
  const field = (name) => pm.getByRole('textbox', { name })
  await expect(field(/^Drive tests, پیشرو فن/)).toHaveValue('25')
  await field(/^Drive tests, پیشرو فن/).fill('22')
  await expect(pm.getByText('asked 25')).toBeVisible()
  await field(/^Drive tests, Sara Ahmadi/).fill('40')
  expect(await problems(pm)).toEqual([])
  await pm.getByRole('button', { name: 'Assign both PIPs' }).click()
  await expect(pm.getByText(/^Waiting for Sara Ahmadi/)).toBeVisible()
  expect(server.calls.at(-1)[1].numbers).toHaveLength(30) // four coordinators and six contractors, three streams
  await expect(pm.getByRole('button', { name: 'Assign both PIPs' })).toHaveCount(0)

  // 3. A coordinator confirms two and asks for another number, with a reason.
  const coordinator = await enter(COORDINATOR)
  await coordinator.getByRole('region', { name: 'Drive tests' }).getByRole('button', { name: 'Comment' }).click()
  await coordinator.getByRole('textbox', { name: 'Your number, Drive tests' }).fill('32')
  await coordinator.getByRole('button', { name: 'Confirm 2, send 1 comment' }).click()
  await expect(coordinator.getByText('Write a few words.')).toBeVisible()
  await coordinator.getByRole('textbox', { name: 'Why?' }).fill('Two roads are closed')
  expect(await problems(coordinator)).toEqual([])
  await coordinator.getByRole('button', { name: 'Confirm 2, send 1 comment' }).click()
  await expect(coordinator.getByRole('region', { name: 'Drive tests' }).getByText('You asked 32')).toBeVisible()

  // 4. The PM takes the number, and approves the rest without an answer.
  await pm.reload()
  await expect(pm.getByText('Two roads are closed')).toBeVisible()
  expect(await problems(pm)).toEqual([])
  await pm.getByRole('button', { name: 'Set 32' }).click()
  await expect(field('Drive tests, Sara Ahmadi, approved')).toHaveValue('32')
  await pm.getByRole('button', { name: 'Approve without an answer' }).click()
  // The two that Sara confirmed are as good as approved.
  await expect(pm.getByText(`Every PIP of ${NEXT} is approved`)).toBeVisible()
  // A number changed later is saved, and approved, when the PM leaves it.
  await field(/^ICT, Sara Ahmadi/).fill('18')
  await field(/^ICT, Sara Ahmadi/).press('Tab')
  await expect(pm.getByText('Sara Ahmadi: 18 is approved')).toBeVisible()
  expect(server.calls.at(-1)).toEqual(['decide', { numbers: [{ side: 'coordinator', id: 21, stream: 'ICT', count: 18 }] }])

  // Each of them sees the word of the PM.
  await coordinator.reload()
  await expect(coordinator.getByText('Your PIP is approved')).toBeVisible()
  await contractor.reload()
  await expect(contractor.getByRole('heading', { name: `Your PIP for ${NEXT}` })).toBeVisible()
  await expect(contractor.getByText('You asked 25')).toBeVisible()

  // 5. This month is followed against both PIPs.
  await pm.getByRole('link', { name: 'This month' }).click()
  await expect(pm.getByRole('heading', { name: `${NOW} PIP` })).toBeVisible()
  await expect(pm.getByText('Most behind: Reza Moradi')).toBeVisible()
  await expect(pm.locator('.pb-row', { hasText: 'Reza Moradi' }).locator('.is-late')).toHaveCount(1)
  expect(await problems(pm)).toEqual([])
  await pm.getByRole('link', { name: 'History' }).click()
  await expect(pm.getByRole('rowheader', { name: 'Assigned' })).toBeVisible()
  expect(await problems(pm)).toEqual([])
})
