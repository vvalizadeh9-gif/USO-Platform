// The Admin area (UEP-84) in a real browser against a small stateful API:
// adding a person, changing access for a role and for one person, moving a
// province, hiding a contractor, the SLA, a file with a difference in it, and
// every page's fit and accessibility.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { PM } from './fixtures.js'
import { ADMIN, AdminServer, VIEWER, openAdmin } from './adminServer.js'

const COORDINATOR = { ...PM, id: 2, username: 'coordinator', role: { name: 'Coordinator' } }
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const PAGES = [
  ['Today', '/admin'], ['People', '/admin/people'], ['Provinces', '/admin/people?view=provinces'], ['Assignment owner', '/admin/people?view=owner'], ['Access by role', '/admin/people?view=access'],
  ['A person', '/admin/people/2'], ['Add a person', '/admin/people/new'], ['Contractors', '/admin/contractors'], ['SLA', '/admin/sla'],
  ['Problem categories', '/admin/problem-categories'], ['Reasons', '/admin/reasons'], ['Data', '/admin/data'], ['Sign-in page', '/admin/sign-in-page'], ['System', '/admin/system'], ['Backup', '/admin/system?view=backup'],
]

const button = (page, name) => page.getByRole('button', { name, exact: true })
const said = (page) => page.locator('.wk-toast')
const sentTo = (server, at) => server.sent.filter(([where]) => where === at).map(([, body]) => body)

test('adding a person: four steps, then the password once', async ({ page }) => {
  const server = await openAdmin(page, '/admin/people')
  await button(page, 'Add a person').click()
  await expect(button(page, 'Next')).toBeDisabled()
  await page.getByLabel('First name').fill('Sina')
  await page.getByLabel('Last name').fill('Ahmadi')
  await page.getByLabel(/Phone number/).fill('09121234567')
  await expect(page.getByLabel('Username')).toHaveValue('s.ahmadi')
  await button(page, 'Role: not chosen').click()
  await page.getByRole('option', { name: 'Coordinator' }).click()
  await button(page, 'Next').click()

  await expect(button(page, 'Next')).toBeDisabled()
  await page.getByRole('checkbox', { name: 'Yazd' }).last().click()
  await page.getByRole('checkbox', { name: 'Fars' }).last().click()
  await expect(page.getByText('2 provinces will move here from another coordinator')).toBeVisible()
  await button(page, 'Next').click()

  await page.getByRole('button', { name: /^Insights/ }).click()
  await page.getByRole('group', { name: /Ranking/ }).getByRole('button', { name: 'Off' }).click()
  await button(page, 'Next').click()

  await expect(button(page, 'Add')).toBeDisabled()
  await page.getByRole('button', { name: /Generate/ }).click()
  await button(page, 'Add').click()

  const card = page.getByRole('dialog', { name: 'To sign in' })
  await expect(card.getByRole('heading', { name: 'Sina Ahmadi' })).toBeVisible()
  const [account] = sentTo(server, 'POST /admin/users')
  expect(account).toMatchObject({ first_name: 'Sina', family_name: 'Ahmadi', username: 's.ahmadi', phone: '09121234567', email: null, sees_all_provinces: false })
  expect(account.province_ids).toHaveLength(2)
  expect(account.password.length).toBeGreaterThanOrEqual(12)
  await expect(card).toContainText(account.password)
  expect(sentTo(server, 'PUT /admin/access/users/:id/overrides')).toEqual([{ levels: { insights_ranking: 'none' } }])

  await card.getByRole('button', { name: 'Done' }).click()
  await expect(page).toHaveURL(/\/admin\/people$/)
  await expect(page.getByText('Sina Ahmadi')).toBeVisible()
  await expect(page.locator('body')).not.toContainText(account.password)
})

test('what was typed for a new person is still there after looking elsewhere', async ({ page }) => {
  await openAdmin(page, '/admin/people/new')
  await page.getByLabel('First name').fill('Sina')
  await page.getByRole('complementary', { name: 'Side bar' }).getByRole('link', { name: /Contractors/ }).click()
  await page.goBack()
  await expect(page.getByLabel('First name')).toHaveValue('Sina')
})

test('changing the access of a role, one tab of an app, and undoing it', async ({ page }) => {
  const server = await openAdmin(page, '/admin/people?view=access')
  const viewer = server.roles.find((r) => r.name === 'Viewer')
  await page.getByRole('button', { name: /^Viewer/ }).click()
  await page.getByRole('button', { name: /^Insights/ }).click()
  const ranking = page.getByRole('group', { name: /Ranking/ })
  await expect(ranking.getByRole('button', { name: 'See' })).toHaveAttribute('aria-pressed', 'true')
  await ranking.getByRole('button', { name: 'Off' }).click()
  await button(page, 'Save').click()
  await expect(said(page)).toContainText('Access is saved')
  expect(viewer.grants.insights_ranking ?? 'none').toBe('none')
  expect(viewer.grants.insights_map).toBe('view')

  await said(page).getByRole('button', { name: 'Undo' }).click()
  await expect(ranking.getByRole('button', { name: 'See' })).toHaveAttribute('aria-pressed', 'true')
  expect(viewer.grants.insights_ranking).toBe('view')
})

test('an Administrator cannot lose People or Access', async ({ page }) => {
  await openAdmin(page, '/admin/people?view=access')
  await page.getByRole('button', { name: /^Admin/ }).first().click()
  await page.getByRole('list', { name: 'Apps' }).getByRole('button', { name: /^Admin/ }).click()
  for (const tab of ['People', 'Access']) {
    const level = page.getByRole('group', { name: `Admin: ${tab}`, exact: true })
    await level.getByRole('button', { name: 'Off' }).click()
    await expect(said(page)).toContainText('Administrators always keep People and Access')
    await expect(level.getByRole('button', { name: 'Change' })).toHaveAttribute('aria-pressed', 'true')
  }
})

test('changing the access of one person sends only what differs', async ({ page }) => {
  const server = await openAdmin(page, '/admin/people/6')
  await button(page, 'Access').click()
  await page.getByRole('button', { name: /^Insights/ }).click()
  await page.getByRole('group', { name: /Ranking/ }).getByRole('button', { name: 'Off' }).click()
  await button(page, 'Save').click()
  await expect(said(page)).toContainText('Saved for Sara')
  expect(sentTo(server, 'PUT /admin/access/users/:id/overrides')).toEqual([{ levels: { insights_ranking: 'none' } }])
  expect(sentTo(server, 'PATCH /admin/users/:id')).toEqual([])
})

test('a province moves with one press, and back with Undo', async ({ page }) => {
  const server = await openAdmin(page, '/admin/people?view=provinces')
  const keepers = page.locator('.adm-keepers')
  await expect(keepers.getByRole('button', { name: /^Zohreh Ahmadi/ })).toContainText('12 provinces')
  const hers = server.people[1].provinces[0].id
  await keepers.getByRole('button', { name: /^Hossein Karimi/ }).click()
  await page.locator('.adm-land').getByRole('button', { name: /Zohreh Ahmadi\. Press to give to Hossein/ }).first().press('Enter')
  await expect(keepers.getByRole('button', { name: /^Hossein Karimi/ })).toContainText('20 provinces')
  expect(server.keeperOf(hers).first_name).toBe('Hossein')
  await said(page).getByRole('button', { name: 'Undo' }).click()
  await expect(keepers.getByRole('button', { name: /^Hossein Karimi/ })).toContainText('19 provinces')
  expect(server.keeperOf(hers).first_name).toBe('Zohreh')
})

test('one coordinator is the assignment owner, and Undo gives it back', async ({ page }) => {
  const server = await openAdmin(page, '/admin/people?view=owner')
  const owner = page.locator('.adm-own li.is-owner')
  await expect(owner).toHaveCount(0)
  const [first, second] = server.assigning().coordinators
  await button(page, `Make ${first.full_name} the owner`).click()
  await expect(owner).toContainText(first.full_name)
  await button(page, `Make ${second.full_name} the owner`).click()
  await expect(owner).toHaveCount(1)
  await expect(owner).toContainText(second.full_name)
  await button(page, 'Undo').click()
  await expect(owner).toContainText(first.full_name)
  expect(sentTo(server, 'PUT /assignment-owner')).toEqual([{ user_id: first.id }, { user_id: second.id }, { user_id: first.id }])
})

test('a contractor is hidden from one job only', async ({ page }) => {
  const server = await openAdmin(page, '/admin/contractors')
  const [firm] = server.firms
  await page.getByRole('checkbox', { name: `${firm.name} in Health check` }).click()
  await expect(said(page)).toContainText('is hidden in health check')
  expect(sentTo(server, 'PATCH /admin/contractors/:id')).toEqual([{ jobs: { hc: false } }])
  await expect(page.getByRole('checkbox', { name: `${firm.name} in Drive test` })).toBeChecked()
})

test('the SLA page keeps a change until it is saved', async ({ page }) => {
  const server = await openAdmin(page, '/admin/sla')
  await page.getByRole('button', { name: /One day more for Do the health check/ }).click()
  expect(server.sent).toEqual([])
  await button(page, 'Save').click()
  await expect(said(page)).toBeVisible()
  expect(sentTo(server, 'PUT /admin/sla-policies')).toEqual([{ changes: [{ step_key: 'hc_check', days: 4, expected_days: 3 }] }])
})

test('a file: UEP recognises it, asks about the difference, brings it in and takes it out', async ({ page }) => {
  const server = await openAdmin(page, '/admin/data', { user: PM })
  await page.locator('input[type=file]').setInputFiles({ name: 'filled.xlsx', mimeType: XLSX, buffer: Buffer.from('PK') })
  await expect(page.getByRole('heading', { name: 'These are drive tests and ICT letters' })).toBeVisible()
  await expect(button(page, '1 value needs an answer')).toBeDisabled()
  await expect(page.getByText('Drive test not done for this site')).toBeVisible()
  await button(page, 'Take all').click()
  await button(page.getByLabel('Import a file'), 'Import').click()
  await expect(said(page)).toContainText('4 changes imported')
  await expect(page.getByRole('heading', { name: 'The file is in' })).toBeVisible()
  await button(page, 'See history').click()
  await expect(page).toHaveURL(/view=history/)
  const list = page.getByRole('region', { name: 'History' })
  await expect(list).toContainText('9 records')
  await list.getByRole('button', { name: 'Revert filled.xlsx' }).click()
  await page.getByRole('dialog', { name: 'Revert this import?' }).getByRole('button', { name: 'Revert import' }).click()
  await expect(list).toContainText('Reverted')
  expect(server.batch.status).toBe('undone')
})

test('the CPM file is sent once, brought in, and then stands in History', async ({ page }) => {
  const server = new AdminServer()
  server.kind = 'cpm'
  await openAdmin(page, '/admin/data', { server })
  const steps = page.getByRole('list', { name: 'Steps' })
  // The steps come with a file, and go when it is done.
  await expect(steps).toHaveCount(0)
  await page.locator('input[type=file]').setInputFiles({ name: 'CPM 1405-10.xlsx', mimeType: XLSX, buffer: Buffer.from('PK') })
  await expect(page.getByRole('heading', { name: 'This is the CPM file' })).toBeVisible()
  await expect(steps.getByRole('listitem')).toHaveCount(4)
  await expect(steps).toContainText('Waiting for you')
  await button(page.getByLabel('Import a file'), 'Import').click()
  await expect(page.getByRole('heading', { name: 'The CPM file is in' })).toBeVisible()
  await expect(steps).toContainText('In UEP')
  await button(page, 'Done').click()
  await expect(steps).toHaveCount(0)

  await button(page, 'History').click()
  const list = page.getByRole('region', { name: 'History' })
  await expect(list.getByRole('row')).toHaveCount(3)
  await expect(list).toContainText('CPM · 4.0 MB')
  // The Admin brings in CPM files, so CPM is the one kind to choose.
  await expect(list.getByRole('group', { name: 'Kind of file' }).getByRole('button')).toHaveText(['All files', 'CPM'])
  await list.getByRole('button', { name: 'CPM', exact: true }).click()
  await expect(list.getByRole('row')).toHaveCount(3)
  // Colours are measured once the table has finished fading in.
  await list.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)))
  const found = await new AxeBuilder({ page }).include('main').analyze()
  expect(found.violations).toEqual([])
})

test('What changed by stage: answer on air, bring back before on air', async ({ page }) => {
  const server = new AdminServer().compareCpm()
  await openAdmin(page, '/admin/data?view=changed', { user: PM, server })
  const list = page.getByRole('region', { name: 'Changed sites', exact: true })
  await list.getByRole('button', { name: 'KR0101' }).click()
  const panel = page.getByRole('dialog', { name: 'Changes of KR0101' })
  await expect(panel).toContainText('2G3G4G')
  await panel.getByRole('switch', { name: 'Back to drive test' }).click()
  await panel.getByRole('button', { name: 'Take it' }).click()
  await page.getByRole('dialog', { name: 'Changes of YZ0303' }).getByRole('button', { name: 'Keep ours' }).click()
  await button(page, 'Save 2 answers').click()
  await expect(said(page)).toContainText('2 sites answered')
  expect(sentTo(server, 'POST /admin/cpm/comparisons/answers')).toEqual([{ answers: [{ requests: [71, 72], take: true, retest: false }, { requests: [73], take: false, retest: false }] }])

  await page.getByRole('region', { name: 'Changed sites by stage' }).getByRole('button', { name: /^Tower installation/ }).click()
  await list.getByRole('button', { name: 'KR0099' }).click()
  await button(page, 'Bring it back').click()
  await expect(said(page)).toContainText('KR0099 is back in UEP')
  const found = await new AxeBuilder({ page }).include('main').analyze()
  expect(found.violations).toEqual([])
})

test('What changed by type: every number opens its list', async ({ page }) => {
  await openAdmin(page, '/admin/data?view=changed', { user: PM, server: new AdminServer().compareCpm() })
  await button(page, 'By type').click()
  const totals = page.getByRole('region', { name: 'Changes by type' }), list = page.getByRole('region', { name: 'All changes' })
  await totals.getByRole('button', { name: /^New Site/ }).click()
  await page.getByRole('button', { name: /^Added\s?\+2$/ }).click()
  await expect(list.getByRole('row')).toHaveCount(3)
  await totals.getByRole('button', { name: /^Villages/ }).click()
  await expect(list).toContainText('Satellite')
  await list.getByRole('button', { name: 'چاه مسافر' }).click()
  await expect(page.getByRole('dialog', { name: 'Changes of چاه مسافر' })).toContainText('Approved')
  await page.keyboard.press('Escape')
  const found = await new AxeBuilder({ page }).include('main').analyze()
  expect(found.violations).toEqual([])
})

for (const viewport of [{ width: 1280, height: 720 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
  test(`What changed fits ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await openAdmin(page, '/admin/data?view=changed', { server: new AdminServer().compareCpm() })
    for (const [name, listed] of [['By stage', 'On air'], ['By type', 'All changes']]) {
      await button(page, name).click()
      await expect(page.getByRole('region', { name: listed, exact: true })).toBeVisible()
      const over = await page.evaluate(() => {
        const wide = (el) => el.scrollWidth - el.clientWidth
        return [wide(document.scrollingElement), document.scrollingElement.scrollHeight - window.innerHeight, ...[...document.querySelectorAll('.wc-scroll, .wc-totals')].map(wide)]
      })
      expect(Math.max(...over)).toBeLessThanOrEqual(0)
    }
  })
}

test('erasing needs the typed words', async ({ page }) => {
  const server = await openAdmin(page, '/admin/system?view=erase')
  await button(page, 'Erase all data').click()
  const sheet = page.getByRole('dialog')
  const erase = sheet.getByRole('button', { name: /^Erase/ })
  await expect(erase).toBeDisabled()
  await sheet.getByRole('textbox').fill('erase')
  await expect(erase).toBeDisabled()
  expect(server.sent).toEqual([])
})

test('the weekly copy: made by hand, downloaded, deleted', async ({ page }) => {
  await openAdmin(page, '/admin/system?view=backup')
  const newest = page.getByRole('region', { name: 'Newest copy' })
  await expect(newest).toContainText('412 uploaded files')
  await expect(newest.getByRole('link', { name: 'Download' })).toHaveAttribute('href', /\/api\/v1\/admin\/backup-files\/3\/download$/)
  await button(page, 'Make a copy now').click()
  await expect(page.getByRole('status', { name: 'Making a copy' })).toBeVisible()
  await expect(button(page, 'Make a copy now')).toBeVisible()
  const earlier = page.getByRole('region', { name: 'Earlier copies' })
  await expect(earlier.getByRole('listitem')).toHaveCount(2)
  await earlier.getByRole('button', { name: /^Delete the copy/ }).first().click()
  await expect(earlier.getByRole('listitem')).toHaveCount(1)
})

test('the first day: nothing is copied before a password is chosen', async ({ page }) => {
  const server = new AdminServer()
  Object.assign(server, { backups: [], copyPassword: null })
  await openAdmin(page, '/admin/system?view=backup', { server })
  await button(page, 'Choose the password').click()
  await page.getByRole('button', { name: 'Generate' }).click()
  const password = await page.getByLabel('Password', { exact: true }).inputValue()
  await button(page, 'I wrote it down, save it').click()
  await expect(page.getByText('No copy yet')).toBeVisible()
  expect(sentTo(server, 'PUT /admin/backup-files/password')).toEqual([{ password }])
})

test('putting a copy back asks for the password and the phrase', async ({ page }) => {
  const server = await openAdmin(page, '/admin/system?view=backup')
  await page.getByLabel('Copy of UEP').setInputFiles({ name: 'uep.uepcopy', mimeType: 'application/octet-stream', buffer: Buffer.from('sample') })
  const go = button(page, 'Replace everything')
  await page.getByLabel('Password of the copy').fill('kite-orbit-47-lemon')
  await expect(go).toBeDisabled()
  await page.getByLabel(/^Type REPLACE EVERYTHING/).fill('REPLACE EVERYTHING')
  await go.click()
  await expect(page.getByText(/^UEP is now the copy of/)).toBeVisible({ timeout: 15000 })
  expect(sentTo(server, 'POST /admin/backup-files/restore/:id/start')).toEqual([{ password: 'kite-orbit-47-lemon', confirm: 'REPLACE EVERYTHING' }])
})

test('a Viewer has no Backup in System', async ({ page }) => {
  await openAdmin(page, '/admin/system?view=backup', { user: VIEWER })
  await page.waitForLoadState('networkidle')
  await expect(page.getByRole('region', { name: /copy$/i })).toHaveCount(0)
})

test('System with Kubernetes not connected still says what it knows', async ({ page }) => {
  await openAdmin(page, '/admin/system')
  await expect(page.getByRole('heading', { name: 'System status: Normal' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Memory' })).toHaveCount(0)
  await button(page, 'Details').click()
  await expect(page.getByRole('dialog', { name: 'System details' })).toContainText('Not connected')
})

test('a Viewer reads Access and Contractors and can change nothing', async ({ page }) => {
  await openAdmin(page, '/admin/people?view=access', { user: VIEWER })
  await expect(page.getByRole('button', { name: /^Insights/ })).toBeVisible()
  await expect(button(page, 'Add a person')).toHaveCount(0)
  await page.getByRole('button', { name: /^Insights/ }).click()
  await expect(page.getByRole('group', { name: /Ranking/ }).getByRole('button', { name: 'Off' })).toBeDisabled()
  await page.goto('/admin/contractors')
  await expect(page.getByRole('checkbox').first()).toBeDisabled()
  await expect(button(page, 'Add a contractor')).toHaveCount(0)
})

test('a coordinator is turned away from the Admin pages, but What changed', async ({ page }) => {
  for (const [, path] of PAGES.filter(([name]) => ['Today', 'People', 'Contractors'].includes(name))) {
    await openAdmin(page, path, { user: COORDINATOR })
    await expect(page.getByText("You don't have access to this page")).toBeVisible()
  }
  await openAdmin(page, '/admin/data', { user: COORDINATOR, server: new AdminServer().compareCpm() })
  await expect(page.getByRole('region', { name: 'On air', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Take/ })).toHaveCount(0)
  await expect(page.locator('input[type=file]')).toHaveCount(0)
})

for (const [width, height] of [[1440, 900], [1366, 768]]) {
  test(`every page fits ${width}x${height}, in the four sizes of text`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const server = await openAdmin(page, '/admin')
    // Leaving while a font still loads cuts its request off, and the network
    // then never counts as idle again.
    await page.waitForLoadState('networkidle')
    for (const [name, path] of PAGES) {
      await page.goto(path)
      await expect(page.locator('.adm-page h1').first(), name).toBeVisible()
      await page.waitForLoadState('networkidle')
      const found = await page.evaluate(() => {
        const texts = [...document.querySelectorAll('.adm-page *')].filter((el) => !el.closest('svg, .uep-search') && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
        return {
          across: document.scrollingElement.scrollWidth - window.innerWidth,
          down: document.scrollingElement.scrollHeight - window.innerHeight,
          odd: [...new Set(texts.map((el) => getComputedStyle(el).fontSize))].filter((s) => !['13px', '14px', '22px', '24px'].includes(s)),
        }
      })
      expect(found.across, `${name} across`).toBeLessThanOrEqual(0)
      expect(found.down, `${name} down`).toBeLessThanOrEqual(0)
      expect(found.odd, `${name} text sizes`).toEqual([])
    }
    expect(server.sent).toEqual([])
  })
}

for (const [name, path] of PAGES) {
  test(`${name} has no serious accessibility problem`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openAdmin(page, path, { user: ADMIN })
    await expect(page.locator('.adm-page h1').first()).toBeVisible()
    await page.waitForLoadState('networkidle')
    const { violations } = await new AxeBuilder({ page }).include('.adm-page').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).slice(0, 4).join(' | ')}`)).toEqual([])
  })
}
