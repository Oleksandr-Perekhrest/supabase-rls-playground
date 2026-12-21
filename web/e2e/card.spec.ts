import { expect, test, type Locator, type Page } from '@playwright/test'
import { addCard } from './cards'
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

async function setup(page: Page, owner: string, title = 'Task one'): Promise<string> {
  await signUp(page, owner)
  const teamId = await createTeamAndBoard(page)
  await addCard(page, 'To do', title)
  return teamId
}

test('Add card is the last tile and opens the full form', async ({ page }) => {
  await signUp(page, 'Full Owner')
  await createTeamAndBoard(page)
  const region = page.getByRole('region', { name: 'To do' })
  await expect(region.getByRole('listitem').last().getByRole('button', { name: 'Add card' })).toBeVisible()
  await region.getByRole('button', { name: 'Add card' }).click()
  const form = page.getByRole('dialog', { name: 'New card' })
  await expect(form.getByRole('heading', { name: 'New card in To do' })).toBeVisible()
  await form.getByLabel('Title').fill('Full card')
  await form.getByLabel('Description').fill('All at once')
  await form.getByLabel('Assignee').selectOption({ label: 'Full Owner' })
  await form.getByRole('button', { name: 'Create card' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).not.toHaveURL(/[?&](new|card)=/)
  await expect(region.getByRole('button', { name: 'Full card' })).toBeVisible()
  const dialog = page.getByRole('dialog', { name: 'Full card' })
  await region.getByRole('button', { name: 'Full card' }).click()
  await expect(dialog.getByLabel('Description')).toHaveValue('All at once')
  await expect(dialog.getByLabel('Assignee').locator('option:checked')).toHaveText('Full Owner')
})

test('the column menu Add card opens the same form', async ({ page }) => {
  await signUp(page, 'Menu Add Owner')
  await createTeamAndBoard(page)
  const region = page.getByRole('region', { name: 'Done' })
  const trigger = region.getByRole('button', { name: 'Column menu' })
  await trigger.click()
  await region.getByRole('menuitem', { name: 'Add card' }).click()
  const form = page.getByRole('dialog', { name: 'New card' })
  await expect(form.getByRole('heading', { name: 'New card in Done' })).toBeVisible()
  await form.getByRole('button', { name: 'Close' }).click()
  await expect(form).toHaveCount(0)
  await expect(trigger).toBeFocused()

  await trigger.click()
  await region.getByRole('menuitem', { name: 'Add card' }).click()
  await expect(form.getByLabel('Column').locator('option:checked')).toHaveText('Done')
  await form.getByLabel('Column').selectOption({ label: 'In progress' })
  await expect(form.getByRole('heading', { name: 'New card in In progress' })).toBeVisible()
  await form.getByLabel('Title').fill('Menu card')
  await form.getByRole('button', { name: 'Create card' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'In progress' }).getByRole('button', { name: 'Menu card' })).toBeVisible()
})

test('a New card draft survives another tab deleting the column it started in', async ({ page }) => {
  await signUp(page, 'Draft Keeper')
  await createTeamAndBoard(page)
  await page.getByRole('region', { name: 'To do' }).getByRole('button', { name: 'Add card' }).click()
  const form = page.getByRole('dialog', { name: 'New card' })
  await form.getByLabel('Column').selectOption({ label: 'In progress' })
  await form.getByLabel('Title').fill('Kept draft')

  const other = await page.context().newPage()
  await other.goto(page.url().split('?')[0]!)
  const doomed = other.getByRole('region', { name: 'To do' })
  await doomed.getByRole('button', { name: 'Column menu' }).click()
  await doomed.getByRole('menuitem', { name: 'Delete column' }).click()
  await other.getByRole('dialog', { name: 'Delete column' }).getByRole('button', { name: 'Delete column' }).click()
  await expect(page.getByRole('region', { name: 'To do' })).toHaveCount(0)
  await other.close()

  await expect(form.getByRole('heading', { name: 'New card in In progress' })).toBeVisible()
  await expect(form.getByLabel('Title')).toHaveValue('Kept draft')
  await form.getByRole('button', { name: 'Create card' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'In progress' }).getByRole('button', { name: 'Kept draft' })).toBeVisible()
})

test('Save keeps the dialog open while a comment is typed but not sent', async ({ page }) => {
  await setup(page, 'Unsent Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByLabel('Add a comment').fill('Not sent yet')
  await dialog.getByLabel('Description').fill('Saved text')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()
  await expect(dialog.getByLabel('Add a comment')).toHaveValue('Not sent yet')
  // The card itself is saved: only the comment still asks.
  await dialog.getByLabel('Add a comment').fill('')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Task one' }).click()
  await expect(dialog.getByLabel('Description')).toHaveValue('Saved text')
})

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

test("comment count shows on the card and follows other people's comments", async ({ page, browser }) => {
  const teamId = await setup(page, 'Count Owner')
  const memberContext = await browser.newContext()
  const member = await memberContext.newPage()
  await signUp(member, 'Count Member')
  await inviteAndJoin(page, teamId, 'member', member)
  await member.getByRole('link', { name: 'Sprint' }).click()
  await page.goto(member.url())
  const tile = page.getByRole('button', { name: 'Task one' })
  await expect(tile).toBeVisible()
  await expect(tile).not.toContainText(/comment/)

  await member.getByRole('button', { name: 'Task one' }).click()
  const dialog = member.getByRole('dialog', { name: 'Task one' })
  await dialog.getByLabel('Add a comment').fill('From the member')
  await dialog.getByRole('button', { name: 'Comment', exact: true }).click()
  await expect(dialog.getByRole('region', { name: 'Comments' })).toContainText('From the member')
  await expect(tile).toContainText('1 comment')

  await dialog.getByRole('region', { name: 'Comments' }).getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(dialog.getByRole('region', { name: 'Comments' }).getByText('From the member')).toHaveCount(0)
  await expect(tile).not.toContainText(/comment/)
  await memberContext.close()
})

test('a dragged card keeps its comment count', async ({ page }) => {
  await setup(page, 'Drag Count Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByLabel('Add a comment').fill('Counted')
  await dialog.getByRole('button', { name: 'Comment', exact: true }).click()
  await expect(dialog.getByRole('region', { name: 'Comments' })).toContainText('Counted')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Task one' }).focus()
  await page.keyboard.press('Space')
  const overlay = page.getByTestId('drag-overlay')
  await expect(overlay).toBeVisible()
  await expect(overlay).toContainText('1 comment')
  await page.keyboard.press('Escape')
  await expect(overlay).toHaveCount(0)
})

test('leaving the page with a dirty card dialog asks the browser to confirm', async ({ page }) => {
  await setup(page, 'Unload Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByLabel('Title').fill('Changed title')
  const asked = new Promise<string>((resolve) => {
    page.once('dialog', (d) => {
      resolve(d.type())
      void d.dismiss()
    })
  })
  await page.close({ runBeforeUnload: true })
  expect(await asked).toBe('beforeunload')
})

test('a clean card dialog lets the page go without asking', async ({ page }) => {
  await setup(page, 'Clean Unload Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  await expect(page.getByRole('dialog', { name: 'Task one' })).toBeVisible()
  let asked = false
  page.on('dialog', (d) => {
    asked = true
    void d.dismiss()
  })
  await page.close({ runBeforeUnload: true })
  await expect.poll(() => page.isClosed()).toBe(true)
  expect(asked).toBe(false)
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

test('a posted or edited comment does not lose new typing or leave the dialog dirty', async ({ page }) => {
  await setup(page, 'Comment Race Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  const comments = dialog.getByRole('region', { name: 'Comments' })

  // Hold the insert's response: the next comment is typed while the first one is still posting.
  let releasePost: () => void = () => {}
  const postGate = new Promise<void>((resolve) => {
    releasePost = resolve
  })
  await page.route('**/rest/v1/card_comments*', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    const response = await route.fetch()
    await postGate
    await route.fulfill({ response })
  })
  await dialog.getByLabel('Add a comment').fill('First note')
  await dialog.getByRole('button', { name: 'Comment', exact: true }).click()
  await dialog.getByLabel('Add a comment').fill('Second note')
  releasePost()
  await expect(comments.getByText('First note')).toBeVisible()
  await expect(dialog.getByLabel('Add a comment')).toHaveValue('Second note')
  await dialog.getByLabel('Add a comment').fill('')
  await page.unrouteAll()

  // Hold every refetch after an edit: the saved edit must not count as unsaved while the list catches up.
  let releaseGet: () => void = () => {}
  const getGate = new Promise<void>((resolve) => {
    releaseGet = resolve
  })
  let holdGets = false
  await page.route('**/rest/v1/card_comments*', async (route) => {
    if (route.request().method() === 'GET' && holdGets) await getGate
    await route.fallback()
  })
  await comments.getByRole('button', { name: 'Edit', exact: true }).click()
  await comments.getByLabel('Edit comment').fill('First note, edited')
  holdGets = true
  await comments.getByRole('button', { name: 'Save comment' }).click()
  await expect(comments.getByLabel('Edit comment')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog', { name: 'Discard changes?' })).toHaveCount(0)
  await expect(dialog).toHaveCount(0)
  releaseGet()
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

// The expanded dialog is min(1100px, 95vw): at 1440 wide that is 1100, never the full viewport.
async function expandedWidthOk(dialog: Locator) {
  const width = (await dialog.boundingBox())?.width ?? 0
  return width > 900 && width <= 1100
}

test('the card dialog header closes and expands, and the size is remembered', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await setup(page, 'Header Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await expect(dialog.getByRole('button', { name: 'Close' })).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Expand card' }).click()
  await expect(dialog.getByRole('button', { name: 'Restore card size' })).toBeVisible()
  await expect.poll(async () => expandedWidthOk(dialog)).toBe(true)
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Task one' }).click()
  await expect(dialog.getByRole('button', { name: 'Restore card size' })).toBeVisible()
  await expect.poll(async () => expandedWidthOk(dialog)).toBe(true)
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
  // Typed, not filled: real key presses are user activation, which changes how Chrome treats Escape.
  await dialog.getByLabel('Title').clear()
  await dialog.getByLabel('Title').pressSequentially('Changed')
  await page.keyboard.press('Escape')
  const confirm = page.getByRole('dialog', { name: 'Discard changes?' })
  await expect(confirm).toBeVisible()
  await expect(confirm.getByText('You have unsaved changes on this card.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(confirm).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Title')).toHaveValue('Changed')
  await expect(dialog.locator(':focus')).toHaveCount(1)
  // Escape is not user activation: on a repeated close request Chrome skips the cancel event and closes
  // the dialog outright (seen in real Chrome on the third Escape; Playwright input does not trigger it).
  // So the app must own Escape: every Escape keydown is handled (default prevented), leaving the browser
  // nothing to close.
  await page.evaluate(() => {
    const w = window as unknown as { escapes: boolean[] }
    w.escapes = []
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') w.escapes.push(e.defaultPrevented)
    })
  })
  await page.keyboard.press('Escape')
  await expect(confirm).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(confirm).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(confirm).toBeVisible()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(confirm).toHaveCount(0)
  await expect(dialog.getByLabel('Title')).toHaveValue('Changed')
  expect(await page.evaluate(() => (window as unknown as { escapes: boolean[] }).escapes)).toEqual([true, true, true, true])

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

/** Lets the matching requests reach the server but holds their responses until `release` is called. */
async function holdResponses(page: Page, url: string, method: string) {
  let release: () => void = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback()
    const response = await route.fetch()
    await gate
    await route.fulfill({ response })
  })
  return release
}

test('a create that lands after Close and Discard does not reopen the dialog', async ({ page }) => {
  await signUp(page, 'Late Create Owner')
  await createTeamAndBoard(page)
  const region = page.getByRole('region', { name: 'To do' })
  const release = await holdResponses(page, '**/rest/v1/cards*', 'POST')
  await region.getByRole('button', { name: 'Add card' }).click()
  const form = page.getByRole('dialog', { name: 'New card' })
  await form.getByLabel('Title').fill('Late card')
  await form.getByRole('button', { name: 'Create card' }).click()
  await form.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('dialog', { name: 'Discard changes?' }).getByRole('button', { name: 'Discard' }).click()
  await expect(form).toHaveCount(0)
  release()
  await expect(region.getByRole('button', { name: 'Late card' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).not.toHaveURL(/[?&]card=/)
})

test('a create that lands while Discard is asked closes instead of opening the card', async ({ page }) => {
  await signUp(page, 'Asked Create Owner')
  await createTeamAndBoard(page)
  const region = page.getByRole('region', { name: 'To do' })
  const release = await holdResponses(page, '**/rest/v1/cards*', 'POST')
  await region.getByRole('button', { name: 'Add card' }).click()
  const form = page.getByRole('dialog', { name: 'New card' })
  await form.getByLabel('Title').fill('Asked card')
  await form.getByRole('button', { name: 'Create card' }).click()
  await form.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog', { name: 'Discard changes?' })).toBeVisible()
  release()
  await expect(region.getByRole('button', { name: 'Asked card' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).not.toHaveURL(/[?&]card=/)
})

test('a save that lands after Discard does not close the next card opened', async ({ page }) => {
  await setup(page, 'Late Save Owner')
  await addCard(page, 'To do', 'Task two')
  await page.getByRole('button', { name: 'Task one' }).click()
  const first = page.getByRole('dialog', { name: 'Task one' })
  const release = await holdResponses(page, '**/rest/v1/cards*', 'PATCH')
  await first.getByLabel('Description').fill('Saved late')
  await first.getByRole('button', { name: 'Save' }).click()
  await first.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('dialog', { name: 'Discard changes?' }).getByRole('button', { name: 'Discard' }).click()
  await expect(first).toHaveCount(0)
  await page.getByRole('button', { name: 'Task two' }).click()
  const second = page.getByRole('dialog', { name: 'Task two' })
  await expect(second).toBeVisible()
  release()
  await page.waitForResponse((r) => r.url().includes('/rest/v1/cards') && r.request().method() === 'GET')
  await page.waitForTimeout(300)
  await expect(second).toBeVisible()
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

test('Back on a dirty edit dialog asks first', async ({ page }) => {
  await setup(page, 'Back Dirty Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await expect(page).toHaveURL(/[?&]card=/)
  await dialog.getByLabel('Title').fill('Changed by Back')
  await page.goBack()
  const confirm = page.getByRole('dialog', { name: 'Discard changes?' })
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: 'Keep editing' }).click()
  await expect(confirm).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Title')).toHaveValue('Changed by Back')
  await expect(page).toHaveURL(/[?&]card=/)

  await page.goBack()
  await confirm.getByRole('button', { name: 'Discard' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Sprint' })).toBeVisible()
  await expect(page).not.toHaveURL(/[?&]card=/)
  await expect(page.getByRole('button', { name: 'Task one' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Changed by Back' })).toHaveCount(0)
})

test('Back on a clean dialog closes the card', async ({ page }) => {
  await setup(page, 'Back Clean Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await expect(dialog).toBeVisible()
  await page.goBack()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: 'Discard changes?' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Sprint' })).toBeVisible()
})

test('Save closes without asking', async ({ page }) => {
  await setup(page, 'Save Close Owner')
  const confirm = page.getByRole('dialog', { name: 'Discard changes?' })

  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByLabel('Title').fill('Task saved')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(confirm).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Task saved' })).toBeVisible()

  await page.getByRole('button', { name: 'Task saved' }).click()
  const saved = page.getByRole('dialog', { name: 'Task saved' })
  await saved.getByLabel('Description').fill('Dirty, then deleted')
  await saved.getByRole('button', { name: 'Delete card' }).click()
  await page.getByRole('dialog', { name: 'Delete card' }).getByRole('button', { name: 'Confirm delete' }).click()
  await expect(saved).toHaveCount(0)
  await expect(confirm).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Task saved' })).toHaveCount(0)

  const region = page.getByRole('region', { name: 'To do' })
  await region.getByRole('button', { name: 'Add card' }).click()
  const form = page.getByRole('dialog', { name: 'New card' })
  await form.getByLabel('Title').fill('Created card')
  await form.getByRole('button', { name: 'Create card' }).click()
  await expect(form).toHaveCount(0)
  await expect(confirm).toHaveCount(0)
  await expect(region.getByRole('button', { name: 'Created card' })).toBeVisible()
})

test('Back on a dirty New card dialog asks first', async ({ page }) => {
  await signUp(page, 'Back New Owner')
  await createTeamAndBoard(page)
  await page.getByRole('region', { name: 'To do' }).getByRole('button', { name: 'Add card' }).click()
  const form = page.getByRole('dialog', { name: 'New card' })
  await form.getByLabel('Title').fill('Half a card')
  await page.goBack()
  await expect(page.getByRole('dialog', { name: 'Discard changes?' })).toBeVisible()
  await expect(form.getByLabel('Title')).toHaveValue('Half a card')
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

test("a fresh comment's time moves on while the dialog stays open", async ({ page }) => {
  await page.clock.install()
  await setup(page, 'Clock Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog.getByLabel('Add a comment').fill('Ticking')
  await dialog.getByRole('button', { name: 'Comment', exact: true }).click()
  const time = dialog.getByRole('region', { name: 'Comments' }).locator('time[datetime]')
  await expect(time).toHaveText('NOW')
  await page.clock.fastForward(61_000)
  await expect(time).not.toHaveText('NOW')
})
