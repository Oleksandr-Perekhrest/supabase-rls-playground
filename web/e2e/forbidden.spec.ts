import { randomUUID } from 'node:crypto'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { addCard } from './cards'
import { demoLogin } from './demo'
import { inviteAndJoin, signUp } from './helpers'

async function openProductLaunch(page: Page) {
  await page.getByRole('link', { name: 'Acme Demo Team' }).click()
  await page.getByRole('link', { name: 'Product Launch' }).click()
  await expect(page.getByRole('heading', { name: 'Product Launch' })).toBeVisible()
}

async function center(target: Locator) {
  await target.scrollIntoViewIfNeeded()
  const b = (await target.boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, top: b.y, bottom: b.y + b.height }
}

test('a viewer edit is filtered by RLS, never shown as saved, and logged', async ({ page, browser }) => {
  const s = randomUUID().slice(0, 8)
  await demoLogin(page, 'Bob (member)')
  await openProductLaunch(page)
  await addCard(page, 'To do', `Forbidden ${s}`)

  const ctxB = await browser.newContext()
  const b = await ctxB.newPage()
  await demoLogin(b, 'Victor (viewer)')
  await openProductLaunch(b)
  await expect(b.getByRole('button', { name: 'Add card' })).toHaveCount(0)

  // Baseline on page A: the newest feed entry is Bob's own create, so no stale denial can satisfy the final check.
  const feed = page.getByRole('complementary', { name: 'Activity' }).getByRole('listitem').filter({ hasNot: page.getByText('LIVE', { exact: true }) })
  await expect(feed.first()).toContainText(`Bob created card "Forbidden ${s}"`)

  await b.getByLabel('Try forbidden actions').check()
  await expect(b.getByRole('button', { name: 'Add card' }).first()).toBeVisible()
  await b.getByTestId('card').filter({ hasText: `Forbidden ${s}` }).click()
  const dialog = b.getByRole('dialog')
  await dialog.getByLabel('Title').fill(`Hacked ${s}`)
  await dialog.getByRole('button', { name: 'Save' }).click()

  const panel = b.getByRole('status', { name: 'Last attempt' })
  await expect(panel).toContainText('Edit cards')
  await expect(panel).toContainText('FILTERED · 0 ROWS')
  await expect(panel).toContainText('Filtered out by RLS')
  await expect(panel).toContainText('cards_update')
  // Not shown as saved: the dialog stays open with an error, and the tile keeps its old title.
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(b.getByTestId('card').filter({ hasText: `Hacked ${s}` })).toHaveCount(0)
  await b.reload()
  await expect(b.getByTestId('card').filter({ hasText: `Forbidden ${s}` })).toBeVisible()
  await expect(b.getByTestId('card').filter({ hasText: `Hacked ${s}` })).toHaveCount(0)

  // Live, without a reload: the denial is now the newest entry (it is newer than Bob's create).
  await expect(feed.first()).toContainText('Victor tried to edit a card — denied by RLS')
  await ctxB.close()
})

test('the demo guard answers before RLS', async ({ page }) => {
  await demoLogin(page, 'Bob (member)')
  await page.getByLabel('Try forbidden actions').check()
  await page.getByRole('link', { name: 'Acme Demo Team' }).click()
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByLabel('Invite role').selectOption('member')
  await page.getByRole('button', { name: 'Create invite' }).click()
  const panel = page.getByRole('status', { name: 'Last attempt' })
  await expect(panel).toContainText('Demo guard (not RLS)')
  await expect(panel).toContainText('On a regular team, RLS would decide with:')
  await expect(panel).toContainText('team_invites_insert')
  await expect(panel).not.toContainText('it allows you; the trigger blocked you')
  await expect(panel).not.toContainText('42501')
})

test('a viewer insert is rejected by RLS', async ({ browser }) => {
  const ownerCtx = await browser.newContext()
  const viewerCtx = await browser.newContext()
  const owner = await ownerCtx.newPage()
  const viewer = await viewerCtx.newPage()
  await signUp(owner, 'Owner Forbidden')
  await owner.getByRole('button', { name: 'Create team' }).click()
  await owner.getByLabel('Team name').fill('Forbidden Team')
  await owner.getByRole('button', { name: 'Create', exact: true }).click()
  await owner.getByRole('link', { name: 'Forbidden Team' }).click()
  await owner.getByRole('button', { name: 'New board' }).click()
  await owner.getByLabel('Board name').fill('Forbidden Board')
  await owner.getByRole('button', { name: 'Create', exact: true }).click()
  const teamId = /\/teams\/([^/]+)/.exec(owner.url())![1]!

  await signUp(viewer, 'Viewer Forbidden')
  await inviteAndJoin(owner, teamId, 'viewer', viewer)
  await viewer.getByRole('link', { name: 'Forbidden Board' }).click()
  await viewer.getByRole('button', { name: 'Account' }).click()
  await viewer.getByRole('menuitem', { name: 'Show RLS panel' }).click()
  await viewer.getByLabel('Try forbidden actions').check()

  const col = viewer.getByRole('region', { name: 'To do' })
  await col.getByRole('button', { name: 'Add card' }).click()
  const form = viewer.getByRole('dialog', { name: 'New card' })
  await form.getByLabel('Title').fill('Nope')
  await form.getByRole('button', { name: 'Create card' }).click()
  const panel = viewer.getByRole('status', { name: 'Last attempt' })
  await expect(panel).toContainText('REJECTED · 42501')
  await expect(panel).toContainText('Rejected by RLS (error 42501)')
  await expect(panel).toContainText('cards_insert')
  // The rejected insert keeps the dialog open with the draft and the error.
  await expect(form.getByRole('alert')).toBeVisible()
  await expect(form.getByLabel('Title')).toHaveValue('Nope')
  await expect(col.getByText('Nope', { exact: true })).toHaveCount(0)
  // The page behind the modal is inert: discard the draft before using the Account menu.
  await form.getByRole('button', { name: 'Close' }).click()
  await viewer.getByRole('dialog', { name: 'Discard changes?' }).getByRole('button', { name: 'Discard' }).click()
  await expect(form).toHaveCount(0)
  // Hiding the panel also switches the mode off: the viewer is back to the real capabilities.
  await viewer.getByRole('button', { name: 'Account' }).click()
  await viewer.getByRole('menuitem', { name: 'Hide RLS panel' }).click()
  await expect(viewer.getByLabel('Try forbidden actions')).toHaveCount(0)
  await expect(col.getByRole('button', { name: 'Add card' })).toHaveCount(0)
  await ownerCtx.close()
  await viewerCtx.close()
})

test('forbidden mode does not leak from a demo tab into a regular account', async ({ browser, page }) => {
  const ownerCtx = await browser.newContext()
  const owner = await ownerCtx.newPage()
  await signUp(owner, 'Owner Leak')
  await owner.getByRole('button', { name: 'Create team' }).click()
  await owner.getByLabel('Team name').fill('Leak Team')
  await owner.getByRole('button', { name: 'Create', exact: true }).click()
  await owner.getByRole('link', { name: 'Leak Team' }).click()
  await owner.getByRole('button', { name: 'New board' }).click()
  await owner.getByLabel('Board name').fill('Leak Board')
  await owner.getByRole('button', { name: 'Create', exact: true }).click()
  const teamId = /\/teams\/([^/]+)/.exec(owner.url())![1]!

  await demoLogin(page, 'Bob (member)')
  await page.getByLabel('Try forbidden actions').check()
  await page.getByRole('button', { name: 'Account' }).click()
  await page.getByRole('menuitem', { name: 'Log out' }).click()
  await page.waitForURL((u) => u.pathname === '/')
  // Logging out already left demo mode; the no-logout path is covered by 'signing up from a demo tab'.
  await signUp(page, 'Viewer Leak')
  expect(await page.evaluate(() => sessionStorage.getItem('demo-tab-id'))).toBeNull()
  await inviteAndJoin(owner, teamId, 'viewer', page)
  await page.getByRole('link', { name: 'Leak Board' }).click()
  await expect(page.getByRole('heading', { name: 'Leak Board' })).toBeVisible()
  await expect(page.getByLabel('Try forbidden actions')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Add card' })).toHaveCount(0)
  await ownerCtx.close()
})

test('an allowed action shows Allowed by RLS', async ({ page }) => {
  const s = randomUUID().slice(0, 8)
  await demoLogin(page, 'Bob (member)')
  await openProductLaunch(page)
  await addCard(page, 'To do', `Allowed ${s}`)
  await expect(page.getByRole('status', { name: 'Last attempt' })).toContainText('Allowed by RLS')
})

test('last attempt is visible without scrolling at 1440×900', async ({ page, browser }) => {
  const s = randomUUID().slice(0, 8)
  await page.setViewportSize({ width: 1440, height: 900 })
  const ctxA = await browser.newContext()
  const a = await ctxA.newPage()
  await demoLogin(a, 'Alice (owner)')
  await addCard(a, 'To do', `Alice's ${s}`)

  await demoLogin(page, 'Bob (member)')
  await page.getByLabel('Try forbidden actions').check()
  await page.getByTestId('card').filter({ hasText: `Alice's ${s}` }).click()
  await page.getByRole('button', { name: 'Delete card' }).click()
  await page.getByRole('button', { name: 'Confirm delete' }).click()
  const panel = page.getByRole('status', { name: 'Last attempt' })
  await expect(panel).toContainText('FILTERED · 0 ROWS')
  await page.getByRole('button', { name: 'Close' }).click()

  const box = await panel.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.y).toBeGreaterThanOrEqual(0)
  expect(box!.y + box!.height).toBeLessThanOrEqual(900)
  await ctxA.close()
})

test('forbidden mode stops counting while the panel is hidden', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await demoLogin(page, 'Victor (viewer)')
  await openProductLaunch(page)
  await page.getByLabel('Try forbidden actions').check()
  await expect(page.getByRole('button', { name: 'Add card' }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Hide side panel' }).click()
  await expect(page.getByRole('button', { name: 'Add card' })).toHaveCount(0)
  await page.getByRole('button', { name: /^Show side panel/ }).click()
  await expect(page.getByRole('button', { name: 'Add card' }).first()).toBeVisible()
})

test('a forbidden card drag snaps back and is explained', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await demoLogin(page, 'Victor (viewer)')
  await openProductLaunch(page)
  await page.getByLabel('Try forbidden actions').check()
  const todo = page.getByRole('region', { name: 'To do' })
  const doing = page.getByRole('region', { name: 'In progress' })
  const card = todo.getByTestId('card').first()
  const title = (await card.innerText()).split('\n')[0]!
  const upper = await center(doing.getByTestId('card').nth(0))
  const lower = await center(doing.getByTestId('card').nth(1))

  const from = await center(card)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x, from.y - 10, { steps: 3 })
  await page.mouse.move(upper.x, (upper.bottom + lower.top) / 2, { steps: 20 })
  await page.mouse.up()

  const panel = page.getByRole('status', { name: 'Last attempt' })
  await expect(panel).toContainText('Move cards')
  // OUTCOME_TEXT.filtered in src/demo/explain.ts (Playwright cannot import src: its JSON needs import attributes).
  await expect(panel).toContainText("Filtered out by RLS: 0 rows affected. You can't see or touch this row.")
  await expect(panel).toContainText('cards_update')
  await expect(todo.getByTestId('card').first()).toContainText(title, { timeout: 3000 })
  await expect(doing.getByTestId('card').filter({ hasText: title })).toHaveCount(0, { timeout: 3000 })
})

test('a forbidden column drag snaps back and is explained', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await demoLogin(page, 'Victor (viewer)')
  await openProductLaunch(page)
  const order = () => page.getByRole('main').getByRole('region').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
  await expect(page.getByRole('main').getByRole('region').first()).toBeVisible()
  await expect(page.getByRole('button', { name: /^Move column / })).toHaveCount(0)
  const before = await order()
  const last = before.at(-1)!
  await page.getByLabel('Try forbidden actions').check()

  const from = await center(page.getByRole('button', { name: `Move column ${last}` }))
  const first = await center(page.getByRole('region', { name: before[0]! }))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x - 10, from.y, { steps: 3 })
  await page.mouse.move(first.x - 100, first.top + 40, { steps: 20 })
  await page.mouse.up()

  const panel = page.getByRole('status', { name: 'Last attempt' })
  await expect(panel).toContainText('Edit columns')
  // OUTCOME_TEXT.filtered in src/demo/explain.ts.
  await expect(panel).toContainText("Filtered out by RLS: 0 rows affected. You can't see or touch this row.")
  await expect(panel).toContainText('columns_update')
  await expect.poll(order, { timeout: 3000 }).toEqual(before)
})

test('a narrow screen offers forbidden mode in the drawer when the rail is hidden', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('side-panel-hidden', '1'))
  await page.setViewportSize({ width: 390, height: 844 })
  await demoLogin(page, 'Victor (viewer)')
  await openProductLaunch(page)
  await page.getByRole('button', { name: /^Show side panel/ }).click()
  const drawer = page.getByRole('dialog', { name: 'Side panel' })
  await expect(drawer.getByLabel('Try forbidden actions')).toBeVisible()
  await drawer.getByLabel('Try forbidden actions').check()
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Add card' }).first()).toBeVisible()
})
