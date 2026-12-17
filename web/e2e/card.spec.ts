import { expect, test, type Page } from '@playwright/test'
import { inviteAndJoin, logIn, signUp } from './helpers'

async function createTeamAndBoard(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Create team' }).click()
  await page.getByLabel('Team name').fill('Card Team')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Card Team' }).click()
  await expect(page).toHaveURL(/\/teams\/[0-9a-f-]{36}$/)
  const teamId = page.url().split('/').pop()!
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Board name').fill('Sprint')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Sprint' }).click()
  await expect(page.getByRole('heading', { name: 'Sprint' })).toBeVisible()
  return teamId
}

async function addCard(page: Page, column: string, title: string): Promise<void> {
  const region = page.getByRole('region', { name: column })
  await region.getByRole('button', { name: 'Add card' }).click()
  await region.getByLabel('Card title').fill(title)
  await region.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(region.getByRole('button', { name: title })).toBeVisible()
}

async function setup(page: Page, owner: string, title = 'Task one'): Promise<string> {
  await signUp(page, owner)
  const teamId = await createTeamAndBoard(page)
  await addCard(page, 'To do', title)
  return teamId
}

test('edit title and description', async ({ page }) => {
  await setup(page, 'Edit Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByLabel('Title').fill('Renamed task')
  await dialog.getByLabel('Description').fill('Some details')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Renamed task' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Renamed task' })).toBeVisible()
  await page.getByRole('button', { name: 'Renamed task' }).click()
  await expect(page.getByRole('dialog', { name: 'Renamed task' }).getByLabel('Description')).toHaveValue('Some details')
})

test('assign a card to yourself', async ({ page }) => {
  await setup(page, 'Assign Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByLabel('Assignee').selectOption({ label: 'Assign Owner' })
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Task one' })).toContainText('Assign Owner')
})

test('move a card with the Column select', async ({ page }) => {
  await setup(page, 'Move Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByLabel('Column').selectOption({ label: 'Done' })
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('region', { name: 'Done' }).getByRole('button', { name: 'Task one' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('region', { name: 'Done' }).getByRole('button', { name: 'Task one' })).toBeVisible()
})

test('add, edit and delete a comment', async ({ page }) => {
  await setup(page, 'Comment Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByLabel('Add a comment').fill('Looks good')
  await dialog.getByRole('button', { name: 'Comment', exact: true }).click()
  const comments = dialog.getByRole('region', { name: 'Comments' })
  await expect(comments.getByText('Looks good')).toBeVisible()
  await expect(comments.getByText('Comment Owner')).toBeVisible()

  await comments.getByRole('button', { name: 'Edit', exact: true }).click()
  await comments.getByLabel('Edit comment').fill('Looks great')
  await comments.getByRole('button', { name: 'Save comment' }).click()
  await expect(comments.getByText('Looks great')).toBeVisible()
  await expect(comments.getByText('Looks good')).toHaveCount(0)

  await comments.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(comments.getByText('Looks great')).toHaveCount(0)
})

test('delete a card', async ({ page }) => {
  await setup(page, 'Delete Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByRole('button', { name: 'Delete card' }).click()
  await page.getByRole('dialog', { name: 'Delete card' }).getByRole('button', { name: 'Confirm delete' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Task one' })).toHaveCount(0)
})

test('a role change mid-session is reported as filtered by RLS', async ({ page, browser }) => {
  const teamId = await setup(page, 'Role Owner')
  const boardUrl = page.url()
  const memberContext = await browser.newContext()
  const memberPage = await memberContext.newPage()
  await signUp(memberPage, 'Role Member')
  await inviteAndJoin(page, teamId, 'member', memberPage)
  await memberPage.goto(boardUrl)
  await memberPage.getByRole('button', { name: 'Task one' }).click()
  const dialog = memberPage.getByRole('dialog', { name: 'Task one' })
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeVisible()
  await dialog.getByLabel('Title').fill('Edited by member')

  await page.goto(`/teams/${teamId}/settings`)
  await page.getByLabel('Role for Role Member').selectOption('viewer')
  await page.reload()
  await expect(page.getByLabel('Role for Role Member')).toHaveValue('viewer')

  await expect(dialog.getByRole('button', { name: 'Save' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog.getByRole('alert')).toHaveText("Filtered out by RLS: you can't see or change this row.")
  await memberContext.close()
})

test("a member who didn't create the card cannot delete it", async ({ page, browser }) => {
  const teamId = await setup(page, 'Creator Owner')
  const boardUrl = page.url()
  const memberContext = await browser.newContext()
  const memberPage = await memberContext.newPage()
  await signUp(memberPage, 'Other Member')
  await inviteAndJoin(page, teamId, 'member', memberPage)
  await memberPage.goto(boardUrl)
  await memberPage.getByRole('button', { name: 'Task one' }).click()
  const dialog = memberPage.getByRole('dialog', { name: 'Task one' })
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Delete card' })).toHaveCount(0)
  await memberContext.close()
})

test('Escape closes the card dialog and returns focus to the card', async ({ page }) => {
  await setup(page, 'Escape Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Task one' })).toBeFocused()
})

test('clicking the backdrop closes the card dialog', async ({ page }) => {
  await setup(page, 'Backdrop Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await expect(dialog).toBeVisible()
  await page.mouse.click(5, 300)
  await expect(dialog).toHaveCount(0)
})

test('dragging a text selection from a field onto the backdrop keeps the dialog and the draft', async ({ page }) => {
  await setup(page, 'Drag Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  const description = dialog.getByLabel('Description')
  await description.fill('Unsaved draft text')
  const box = (await description.boundingBox())!
  await page.mouse.move(box.x + 20, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(5, 300)
  await page.mouse.up()
  // The close is a synchronous click handler plus a React commit: let both run before asserting.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await expect(dialog).toBeVisible()
  await expect(description).toHaveValue('Unsaved draft text')
})

test('Escape in the delete confirm closes only the confirm', async ({ page }) => {
  await setup(page, 'Confirm Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByRole('button', { name: 'Delete card' }).click()
  const confirm = page.getByRole('dialog', { name: 'Delete card' })
  await expect(confirm).toBeVisible()
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(confirm).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await expect(dialog.locator(':focus')).toHaveCount(1)
})

test('Cancel in the delete confirm returns focus into the card dialog', async ({ page }) => {
  await setup(page, 'Cancel Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByRole('button', { name: 'Delete card' }).click()
  await page.getByRole('dialog', { name: 'Delete card' }).getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog.getByRole('button', { name: 'Delete card' })).toBeFocused()
})

test('the card dialog header closes and expands, and the size is remembered', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await setup(page, 'Header Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await expect(dialog.getByRole('button', { name: 'Close' })).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Expand card' }).click()
  await expect(dialog.getByRole('button', { name: 'Restore card size' })).toBeVisible()
  await expect.poll(async () => (await dialog.boundingBox())?.width ?? 0).toBeGreaterThan(900)
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Task one' }).click()
  await expect(dialog.getByRole('button', { name: 'Restore card size' })).toBeVisible()
  await expect.poll(async () => (await dialog.boundingBox())?.width ?? 0).toBeGreaterThan(900)
  await dialog.getByRole('button', { name: 'Restore card size' }).click()
  await expect.poll(async () => (await dialog.boundingBox())?.width ?? 0).toBeLessThanOrEqual(640)
})

test('an expanded dialog fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await setup(page, 'Phone Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByRole('button', { name: 'Expand card' }).click()
  await expect(dialog.getByRole('button', { name: 'Restore card size' })).toBeVisible()
  expect((await dialog.boundingBox())!.width).toBeLessThanOrEqual(375)
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(375)
  const description = await dialog.getByLabel('Description').boundingBox()
  const comments = await dialog.getByRole('region', { name: 'Comments' }).boundingBox()
  expect(comments!.y).toBeGreaterThan(description!.y)
})

test('closing with unsaved changes asks first', async ({ page }) => {
  await setup(page, 'Dirty Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByLabel('Title').fill('Changed')
  await page.keyboard.press('Escape')
  const confirm = page.getByRole('dialog', { name: 'Discard changes?' })
  await expect(confirm).toBeVisible()
  await expect(confirm.getByText('You have unsaved changes on this card.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(confirm).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Title')).toHaveValue('Changed')
  await expect(dialog.locator(':focus')).toHaveCount(1)

  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: 'Keep editing' }).click()
  await expect(confirm).toHaveCount(0)
  await expect(dialog).toBeVisible()

  await dialog.getByRole('button', { name: 'Close' }).click()
  await confirm.getByRole('button', { name: 'Discard' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Task one' })).toBeVisible()
})

test('a typed comment also counts as unsaved', async ({ page }) => {
  await setup(page, 'Comment Dirty Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByLabel('Add a comment').fill('Half a thought')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog', { name: 'Discard changes?' })).toBeVisible()
})

test('a clean dialog closes without asking', async ({ page }) => {
  await setup(page, 'Clean Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: 'Discard changes?' })).toHaveCount(0)
})

test('a card deleted elsewhere while dirty closes without asking', async ({ page, browser }) => {
  const { email, password } = await signUp(page, 'Gone Owner')
  await createTeamAndBoard(page)
  await addCard(page, 'To do', 'Task one')
  const boardUrl = page.url()
  const other = await browser.newContext()
  const otherPage = await other.newPage()
  await logIn(otherPage, email, password)
  await expect(otherPage).toHaveURL(/\/teams$/)
  await otherPage.goto(boardUrl)

  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByLabel('Title').fill('Changed')

  await otherPage.getByRole('button', { name: 'Task one' }).click()
  await otherPage.getByRole('dialog', { name: 'Task one' }).getByRole('button', { name: 'Delete card' }).click()
  await otherPage.getByRole('dialog', { name: 'Delete card' }).getByRole('button', { name: 'Confirm delete' }).click()

  const gone = page.getByRole('dialog', { name: 'Card not found' })
  await expect(gone).toBeVisible()
  await gone.getByRole('button', { name: 'Close' }).click()
  await expect(gone).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: 'Discard changes?' })).toHaveCount(0)
  await other.close()
})

test('a remote rename does not make a clean dialog dirty', async ({ page, browser }) => {
  const { email, password } = await signUp(page, 'Rename Owner')
  await createTeamAndBoard(page)
  await addCard(page, 'To do', 'Task one')
  const boardUrl = page.url()
  const other = await browser.newContext()
  const otherPage = await other.newPage()
  await logIn(otherPage, email, password)
  await expect(otherPage).toHaveURL(/\/teams$/)
  await otherPage.goto(boardUrl)

  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await expect(dialog).toBeVisible()

  await otherPage.getByRole('button', { name: 'Task one' }).click()
  const otherDialog = otherPage.getByRole('dialog', { name: 'Task one' })
  await otherDialog.getByLabel('Title').fill('Renamed elsewhere')
  await otherDialog.getByRole('button', { name: 'Save' }).click()
  await expect(otherDialog).toHaveCount(0)

  await expect(page.getByRole('button', { name: 'Renamed elsewhere' })).toBeVisible()
  // The dialog's accessible name follows the live card title.
  const renamed = page.getByRole('dialog', { name: 'Renamed elsewhere' })
  await renamed.getByRole('button', { name: 'Close' }).click()
  await expect(renamed).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: 'Discard changes?' })).toHaveCount(0)
  await other.close()
})

test('comments are a separate, counted band', async ({ page }) => {
  await setup(page, 'Band Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByLabel('Add a comment').fill('Looks good')
  await dialog.getByRole('button', { name: 'Comment', exact: true }).click()
  const comments = dialog.getByRole('region', { name: 'Comments' })
  await expect(comments.getByText('Comments · 1')).toBeVisible()
  await expect(comments.locator('time[datetime]')).toHaveCount(1)
  const bg = (l: typeof comments) => l.evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(await bg(comments)).not.toBe(await bg(dialog))
})
