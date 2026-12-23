// One site's whole way through the Drive test app (UEP-83), across the PM and
// the contractor: rejected in the health check, fixed by its team, checked
// again, tested, sent back, tested again, done, and submitted to ICT.
import { expect, test } from '@playwright/test'
import { DtRoundServer, SITE } from './dtRoundServer.js'
import { CONTRACTOR, PM } from './fixtures.js'
import { signIn } from './mockApi.js'

const said = (page, words) => expect(page.locator('.wk-toast')).toContainText(words)
const press = (page, name) => page.getByRole('button', { name }).click()
const tickSite = (page) => page.getByRole('checkbox', { name: `Select ${SITE.site_code}` }).check()

test('a site goes the whole way, and its history tells it', async ({ browser }) => {
  test.setTimeout(90000)
  const server = new DtRoundServer()
  const enter = async (user) => {
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage()
    await signIn(page, user)
    await server.serve(page)
    return page
  }
  const [pm, contractor] = await Promise.all([PM, CONTRACTOR].map(enter))

  const assign = async (path) => {
    await pm.goto(path)
    await tickSite(pm)
    await pm.getByRole('radio', { name: /^پیشرو فن/ }).click()
    await press(pm, /^Assign 1 to/)
    await said(pm, '1 site assigned')
    await expect(pm.getByText('Nothing to assign')).toBeVisible()
  }
  const sendCheck = async (onlyNormal) => {
    await contractor.goto('/my-health-check')
    const result = (tech, name) => contractor.getByRole('group', { name: `${tech} result` }).getByRole('button', { name, exact: true }).click()
    await result('2G', 'Normal')
    await result('4G', onlyNormal ? 'Normal' : 'Not normal')
    if (!onlyNormal) await contractor.getByLabel('What is wrong on 4G?').fill('No power on site')
    await press(contractor, 'Send result')
    await said(contractor, onlyNormal ? 'ready' : 'not ready')
  }

  await test.step('it is checked, and 4G is not normal', async () => {
    await assign('/health-check')
    await sendCheck(false)
  })

  await test.step('the PM sends it to a team, by the category of the problem', async () => {
    await pm.goto('/health-check?tab=checks')
    await expect(pm.locator('.wk-rows')).toContainText('4G No power on site')
    await tickSite(pm)
    await press(pm, 'Send to problematic')
    await press(pm, 'Temp Power')
    await press(pm, 'Send to basket')
    await said(pm, 'sent to problematic: Temp Power')
  })

  await test.step('the basket shows the category in the list and the words in the history; it is fixed', async () => {
    await pm.goto('/health-check?tab=remediation')
    await expect(pm.locator('.wk-rows')).toContainText('Temp Power')
    await expect(pm.locator('.wk-rows')).not.toContainText('No power on site')
    await expect(pm.locator('.dta-act')).toContainText('4G: No power on site')
    await press(pm, /^Mark fixed for/)
    await pm.getByLabel('What was done?').fill('Power is back')
    await press(pm, 'Mark fixed')
    await said(pm, 'fixed, back to a health check')
  })

  await test.step('it is checked again; the contractor sees what was wrong', async () => {
    await assign('/health-check')
    await contractor.goto('/my-health-check')
    await expect(contractor.getByRole('note')).toContainText('Fixed by Temp Power')
    await sendCheck(true)
    await pm.goto('/health-check?tab=checks')
    await tickSite(pm)
    await press(pm, 'Send to drive test')
    await said(pm, 'sent to drive test')
  })

  const sendTest = async () => {
    await contractor.goto('/my-drive-tests')
    await press(contractor, 'Pick a day')
    await contractor.getByRole('dialog').getByRole('button', { name: /^Today/ }).click()
  }

  await test.step('it is tested, with one report per village', async () => {
    await assign('/drive-test')
    await sendTest()
    await contractor.getByLabel('SSV report files').setInputFiles(['252901', '252902'].map((code) => ({ name: `SSV_${code}.zip`, mimeType: 'application/zip', buffer: Buffer.from('x') })))
    await expect(contractor.getByRole('heading', { name: 'All 14 items passed' })).toBeVisible()
    await press(contractor, 'Send for approval')
    await said(contractor, 'sent for approval')
  })

  await test.step('the PM sends it back; the contractor says what changed', async () => {
    await pm.goto('/drive-test?tab=tests')
    await expect(pm.getByRole('heading', { name: 'All 14 items passed' })).toBeVisible()
    await press(pm, 'Send back')
    await pm.getByRole('radio', { name: 'Route incomplete' }).click()
    await press(pm, 'Send back as round 2')
    await said(pm, 'sent back: Route incomplete')
    await sendTest()
    await expect(contractor.getByRole('note')).toContainText('Sent back: Route incomplete')
    await contractor.getByLabel('What did you change?').fill('Drove the north road')
    await press(contractor, 'Send for approval')
    await said(contractor, 'sent for approval')
  })

  await test.step('it is DT done, and the contractor sees it is not submitted yet', async () => {
    await pm.goto('/drive-test?tab=tests')
    await expect(pm.getByRole('note')).toContainText('Drove the north road')
    await press(pm, 'Confirm drive-tested')
    await said(pm, 'confirmed as drive-tested')
    await contractor.goto('/my-submissions')
    await expect(contractor.locator('.dta-tally')).toContainText('1 not submitted')
  })

  await test.step('it goes to ICT in the next batch', async () => {
    await pm.goto('/submissions')
    await tickSite(pm)
    await press(pm, 'Create draft #41')
    await expect(pm).toHaveURL(/\/submissions\/batches\/41$/)
    await pm.getByLabel('Letter no.').fill('4841/1405')
    await press(pm, 'Letter date: open the calendar')
    await pm.getByRole('dialog', { name: 'Letter date' }).getByRole('button', { name: /^Today/ }).click()
    await press(pm, 'Mark as sent')
    await said(pm, 'marked as sent')
    await expect(pm.getByRole('button', { name: 'Add PDF, MTN to ICT HQ' })).toBeVisible()
    await contractor.goto('/my-submissions')
    await expect(contractor.locator('.dta-tally')).toContainText('1 submitted')
  })

  await test.step('the history has every round, from the end to the beginning', async () => {
    await pm.goto('/drive-test?tab=history')
    const story = pm.locator('.dta-act')
    await expect(story.getByText('Sent to ICT in batch #41')).toBeVisible()
    for (const words of ['Drive test, round 2', 'Sent back: Route incomplete', 'Drive test, round 1', 'Health check, round 2', 'Fixed by Temp Power', 'Rejected: 4G not normal', 'Health check, round 1']) {
      await expect(story.getByText(words, { exact: true })).toHaveCount(1)
    }
  })
})
