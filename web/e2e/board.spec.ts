import { expect, test, type Locator, type Page } from '@playwright/test'
import { inviteAndJoin, signUp } from './helpers'

async function createTeamAndBoard(page: Page, boardName = 'Sprint'): Promise<string> {
  await page.getByRole('button', { name: 'Create team' }).click()
  await page.getByLabel('Team name').fill('Board Team')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Board Team' }).click()
  await expect(page).toHaveURL(/\/teams\/[0-9a-f-]{36}$/)
  const teamId = page.url().split('/').pop()!
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Board name').fill(boardName)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: boardName }).click()
  await expect(page.getByRole('heading', { name: boardName })).toBeVisible()
  return teamId
}

async function addCard(page: Page, column: string, title: string): Promise<void> {
  const region = page.getByRole('region', { name: column })
  await region.getByRole('button', { name: 'Add card' }).click()
  await region.getByLabel('Card title').fill(title)
  await region.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(region.getByRole('button', { name: title })).toBeVisible()
}

async function cardTitles(page: Page, column: string): Promise<string[]> {
  const region = page.getByRole('region', { name: column })
  return region.getByTestId('card').allInnerTexts()
}

async function drag(page: Page, source: Locator, target: Locator, where: 'center' | 'bottom'): Promise<void> {
  const from = (await source.boundingBox())!
  const to = (await target.boundingBox())!
  const x = to.x + to.width / 2
  const y = where === 'center' ? to.y + to.height / 2 : to.y + to.height - 2
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(x, y, { steps: 10 })
  await page.mouse.up()
}

test('a new board has the three default columns', async ({ page }) => {
  await signUp(page, 'Board Owner')
  await createTeamAndBoard(page)
  for (const name of ['To do', 'In progress', 'Done']) {
    await expect(page.getByRole('region', { name })).toBeVisible()
  }
})

test('cards keep their order and can be dragged between columns', async ({ page }) => {
  await signUp(page, 'Drag Owner')
  await createTeamAndBoard(page)
  await addCard(page, 'To do', 'First')
  await addCard(page, 'To do', 'Second')
  expect(await cardTitles(page, 'To do')).toEqual(['First', 'Second'])

  await drag(
    page,
    page.getByRole('button', { name: 'Second' }),
    page.getByRole('region', { name: 'In progress' }),
    'center',
  )
  await expect(page.getByRole('region', { name: 'In progress' }).getByRole('button', { name: 'Second' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('region', { name: 'In progress' }).getByRole('button', { name: 'Second' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'To do' }).getByRole('button', { name: 'First' })).toBeVisible()
})

test('reordering within a column persists', async ({ page }) => {
  await signUp(page, 'Reorder Owner')
  await createTeamAndBoard(page)
  for (const t of ['First', 'Second', 'Third']) await addCard(page, 'To do', t)

  await drag(page, page.getByRole('button', { name: 'First' }), page.getByRole('button', { name: 'Third' }), 'bottom')
  await expect.poll(() => cardTitles(page, 'To do')).toEqual(['Second', 'Third', 'First'])
  await page.reload()
  await expect.poll(() => cardTitles(page, 'To do')).toEqual(['Second', 'Third', 'First'])
})

test('add a column', async ({ page }) => {
  await signUp(page, 'Column Owner')
  await createTeamAndBoard(page)
  await page.getByRole('button', { name: 'Add column' }).click()
  await page.getByLabel('Column name').fill('Review')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('region').last()).toHaveAccessibleName('Review')
})

test('a viewer sees no add controls', async ({ page, browser }) => {
  await signUp(page, 'Viewer Board Owner')
  const teamId = await createTeamAndBoard(page)
  const viewerContext = await browser.newContext()
  const viewerPage = await viewerContext.newPage()
  await signUp(viewerPage, 'Board Viewer')
  await inviteAndJoin(page, teamId, 'viewer', viewerPage)
  await viewerPage.getByRole('link', { name: 'Sprint' }).click()
  await expect(viewerPage.getByRole('region', { name: 'To do' })).toBeVisible()
  await expect(viewerPage.getByRole('button', { name: 'Add card' })).toHaveCount(0)
  await expect(viewerPage.getByRole('button', { name: 'Add column' })).toHaveCount(0)
  await viewerContext.close()
})

test('rename and delete a board', async ({ page }) => {
  await signUp(page, 'Menu Owner')
  await createTeamAndBoard(page)
  await page.getByRole('button', { name: 'Board menu' }).click()
  await page.getByRole('menuitem', { name: 'Rename board' }).click()
  await page.getByLabel('Board name').fill('Sprint 2')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { name: 'Sprint 2' })).toBeVisible()

  await page.getByRole('button', { name: 'Board menu' }).click()
  await page.getByRole('menuitem', { name: 'Delete board' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete board' }).click()
  await expect(page).toHaveURL(/\/teams\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('link', { name: 'Sprint 2' })).toHaveCount(0)
})

test('deleting a column asks for confirmation first', async ({ page }) => {
  await signUp(page, 'Column Delete Owner')
  await createTeamAndBoard(page)
  await addCard(page, 'In progress', 'Doomed')
  const region = page.getByRole('region', { name: 'In progress' })

  await region.getByRole('button', { name: 'Column menu' }).click()
  await region.getByRole('menuitem', { name: 'Delete column' }).click()
  const dialog = page.getByRole('dialog', { name: 'Delete column' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(region.getByRole('button', { name: 'Doomed' })).toBeVisible()

  await region.getByRole('button', { name: 'Column menu' }).click()
  await region.getByRole('menuitem', { name: 'Delete column' }).click()
  await page.getByRole('dialog', { name: 'Delete column' }).getByRole('button', { name: 'Delete column' }).click()
  await expect(page.getByRole('region', { name: 'In progress' })).toHaveCount(0)
})

test('dragging shows a preview', async ({ page }) => {
  await signUp(page, 'Preview Owner')
  await createTeamAndBoard(page)
  await addCard(page, 'To do', 'First')
  await addCard(page, 'To do', 'Second')
  const from = (await page.getByRole('button', { name: 'First' }).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 40, from.y + from.height / 2 + 10, { steps: 8 })
  const overlay = page.getByTestId('drag-overlay')
  await expect(overlay).toBeVisible()
  await expect(overlay).toContainText('First')
  const to = (await page.getByRole('region', { name: 'In progress' }).boundingBox())!
  await page.mouse.move(to.x + to.width / 2, to.y + 120, { steps: 10 })
  await page.mouse.up()
  await expect(page.getByRole('region', { name: 'In progress' }).getByRole('button', { name: 'First' })).toBeVisible()
  await expect(page.getByTestId('drag-overlay')).toHaveCount(0)
})

test('the board scrolls instead of clipping columns', async ({ page }) => {
  await signUp(page, 'Scroll Owner')
  await createTeamAndBoard(page)
  for (const n of ['A', 'B', 'C', 'D']) {
    await page.getByRole('button', { name: 'Add column' }).click()
    await page.getByLabel('Column name').fill(`Col ${n}`)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByRole('region', { name: `Col ${n}` })).toBeAttached()
  }
  const last = page.getByRole('region', { name: 'Col D' })
  const scroller = page.getByTestId('board-scroller')
  expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
  await scroller.evaluate((el) => (el.scrollLeft = 0))
  await last.scrollIntoViewIfNeeded()
  expect(await scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  const box = (await last.boundingBox())!
  const vw = page.viewportSize()!.width
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(vw)
  await expect(page.getByRole('complementary', { name: 'Activity' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('a long card title stays inside its column', async ({ page }) => {
  await signUp(page, 'Long Owner')
  await createTeamAndBoard(page)
  const title = 'x'.repeat(120)
  await addCard(page, 'To do', title)
  const region = (await page.getByRole('region', { name: 'To do' }).boundingBox())!
  const card = (await page.getByTestId('card').boundingBox())!
  expect(card.width).toBeLessThanOrEqual(region.width)
  const face = page.getByTestId('card').locator('[title]').first()
  expect(await face.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  expect(await face.evaluate((el) => getComputedStyle(el).webkitLineClamp)).toBe('3')
})

test('copy the public link', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await signUp(page, 'Copy Owner')
  await createTeamAndBoard(page)
  await page.getByRole('button', { name: 'Board menu' }).click()
  await page.getByRole('menuitem', { name: 'Make board public' }).click()
  await expect(page.getByLabel('Public link')).toBeVisible()
  await page.getByRole('button', { name: 'Copy link' }).click()
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
})

test('a public board keeps the page inside a phone viewport, and signed-in owners get no anon-role sentence', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signUp(page, 'Narrow Owner')
  await createTeamAndBoard(page)
  await page.getByRole('button', { name: 'Board menu' }).click()
  await page.getByRole('menuitem', { name: 'Make board public' }).click()
  const link = page.getByLabel('Public link')
  await expect(link).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  // Clipped overflow does not widen the page, so also check the field itself stays on screen.
  const field = (await link.boundingBox())!
  expect(field.x + field.width).toBeLessThanOrEqual(390 - 16)
  expect(field.width).toBeGreaterThanOrEqual(160)

  await page.goto(await link.inputValue())
  await expect(page.getByText('Public board — read-only view. Anyone with this link can see it.')).toBeVisible()
  await expect(page.getByText('RLS for the anon role')).toHaveCount(0)
})

test('focus returns to the menu trigger after menu actions', async ({ page }) => {
  await signUp(page, 'Focus Owner')
  await createTeamAndBoard(page)
  const boardMenu = page.getByRole('button', { name: 'Board menu' })
  await boardMenu.click()
  await page.getByRole('menuitem', { name: 'Make board public' }).click()
  await expect(page.getByLabel('Public link')).toBeVisible()
  await expect(boardMenu).toBeFocused()

  await boardMenu.click()
  await page.getByRole('menuitem', { name: 'Delete board' }).click()
  await page.getByRole('dialog', { name: 'Delete board' }).getByRole('button', { name: 'Cancel' }).click()
  await expect(boardMenu).toBeFocused()

  const region = page.getByRole('region', { name: 'To do' })
  const columnMenu = region.getByRole('button', { name: 'Column menu' })
  await columnMenu.click()
  await region.getByRole('menuitem', { name: 'Delete column' }).click()
  await page.getByRole('dialog', { name: 'Delete column' }).getByRole('button', { name: 'Cancel' }).click()
  await expect(columnMenu).toBeFocused()
})

test('a card button reads title plus assignee only when assigned', async ({ page }) => {
  await signUp(page, 'Text Owner')
  await createTeamAndBoard(page)
  await addCard(page, 'To do', 'Plain')
  expect(await page.getByTestId('card').innerText()).toBe('Plain')
  await page.getByRole('button', { name: 'Plain' }).click()
  const dialog = page.getByRole('dialog', { name: 'Plain' })
  await dialog.getByLabel('Assignee').selectOption({ label: 'Text Owner' })
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => page.getByTestId('card').innerText()).toBe('Plain\nText Owner')
})

async function longColumn(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 720 })
  await signUp(page, 'Scroll Owner')
  await createTeamAndBoard(page)
  for (let i = 1; i <= 15; i++) await addCard(page, 'To do', `Card ${i}`)
}

test('a long column scrolls inside itself', async ({ page }) => {
  await longColumn(page)
  const region = page.getByRole('region', { name: 'To do' })
  const scroll = region.getByTestId('column-scroll')
  expect(await scroll.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  expect(await page.getByTestId('board-scroller').evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true)
  expect(await page.evaluate(() => document.scrollingElement!.scrollHeight <= window.innerHeight + 1)).toBe(true)
  await scroll.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await expect(region.getByRole('button', { name: 'Card 15' })).toBeInViewport()
  await expect(region.getByRole('button', { name: 'Add card' })).toBeInViewport()
})

test('column menu offers Add card', async ({ page }) => {
  await signUp(page, 'Menu Owner')
  await createTeamAndBoard(page)
  const region = page.getByRole('region').first()
  await region.getByRole('button', { name: 'Column menu' }).click()
  await region.getByRole('menuitem', { name: 'Add card' }).click()
  const input = region.getByRole('textbox', { name: 'Card title' })
  await expect(input).toBeFocused()
  await expect(input).toBeInViewport()
  // Choosing it again while the form is open keeps focus on the input.
  await input.blur()
  await region.getByRole('button', { name: 'Column menu' }).click()
  await region.getByRole('menuitem', { name: 'Add card' }).click()
  await expect(input).toBeFocused()
  await expect(input).toBeInViewport()
  await input.fill('From menu')
  await input.press('Enter')
  await expect(region.getByTestId('card').filter({ hasText: 'From menu' })).toBeVisible()
})

test('a dragged card auto-scrolls a long column', async ({ page }) => {
  await longColumn(page)
  const scroll = page.getByRole('region', { name: 'To do' }).getByTestId('column-scroll')
  const card = page.getByRole('button', { name: 'Card 1', exact: true })
  const from = (await card.boundingBox())!
  const box = (await scroll.boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2, box.y + box.height - 8, { steps: 15 })
  await page.waitForTimeout(600)
  expect(await scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await page.mouse.up()
})

async function box(target: Locator) {
  await target.scrollIntoViewIfNeeded()
  return (await target.boundingBox())!
}

async function grab(page: Page, card: Locator): Promise<void> {
  const from = await box(card)
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  // Past the 5px activation distance, so the drag has started before the real move.
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 - 10, { steps: 3 })
}

async function threeCards(page: Page, name: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signUp(page, name)
  await createTeamAndBoard(page)
  for (const t of ['One', 'Two', 'Three']) await addCard(page, 'To do', t)
}

test('a card dropped between two cards lands between them', async ({ page }) => {
  await threeCards(page, 'Gap Owner')
  const one = await box(page.getByRole('button', { name: 'One', exact: true }))
  const two = await box(page.getByRole('button', { name: 'Two' }))
  await grab(page, page.getByRole('button', { name: 'Three' }))
  await page.mouse.move(one.x + one.width / 2, (one.y + one.height + two.y) / 2, { steps: 15 })
  await page.mouse.up()
  await expect.poll(() => cardTitles(page, 'To do')).toEqual(['One', 'Three', 'Two'])
  await page.reload()
  await expect.poll(() => cardTitles(page, 'To do')).toEqual(['One', 'Three', 'Two'])
})

test('cards make room while dragging', async ({ page }) => {
  await threeCards(page, 'Room Owner')
  const one = page.getByRole('button', { name: 'One', exact: true })
  const before = await box(one)
  await grab(page, page.getByRole('button', { name: 'Three' }))
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 4, { steps: 15 })
  await expect.poll(async () => (await one.boundingBox())!.y).toBeGreaterThanOrEqual(before.y + 20)
  await page.mouse.up()
  await expect.poll(() => cardTitles(page, 'To do')).toEqual(['Three', 'One', 'Two'])

  // Across columns too: a card in the other column moves down under the dragged one.
  await addCard(page, 'In progress', 'Doing')
  const doing = page.getByRole('button', { name: 'Doing' })
  const doingBefore = await box(doing)
  await grab(page, page.getByRole('button', { name: 'Two' }))
  await page.mouse.move(doingBefore.x + doingBefore.width / 2, doingBefore.y + doingBefore.height / 4, { steps: 15 })
  await expect.poll(async () => (await doing.boundingBox())!.y).toBeGreaterThanOrEqual(doingBefore.y + 20)
  await page.mouse.up()
  await expect.poll(() => cardTitles(page, 'In progress')).toEqual(['Two', 'Doing'])
})

test('a card dropped below the last card or into an empty column lands last', async ({ page }) => {
  await threeCards(page, 'Last Owner')
  await addCard(page, 'In progress', 'Doing A')
  await addCard(page, 'In progress', 'Doing B')

  const doing = page.getByRole('region', { name: 'In progress' })
  const last = await box(doing.getByRole('button', { name: 'Doing B' }))
  await grab(page, page.getByRole('button', { name: 'One', exact: true }))
  await page.mouse.move(last.x + last.width / 2, last.y + last.height + 40, { steps: 15 })
  await page.mouse.up()
  await expect.poll(() => cardTitles(page, 'In progress')).toEqual(['Doing A', 'Doing B', 'One'])

  const done = await box(page.getByRole('region', { name: 'Done' }).getByTestId('column-scroll'))
  await grab(page, page.getByRole('button', { name: 'Two' }))
  await page.mouse.move(done.x + done.width / 2, done.y + 40, { steps: 15 })
  await page.mouse.up()
  await expect.poll(() => cardTitles(page, 'Done')).toEqual(['Two'])
  await page.reload()
  await expect.poll(() => cardTitles(page, 'In progress')).toEqual(['Doing A', 'Doing B', 'One'])
  await expect.poll(() => cardTitles(page, 'Done')).toEqual(['Two'])
  await expect.poll(() => cardTitles(page, 'To do')).toEqual(['Three'])
})

test('keyboard reorders within a column', async ({ page }) => {
  await threeCards(page, 'Keys Owner')
  const two = page.getByRole('button', { name: 'Two' })
  const twoBefore = await box(two)
  await page.getByRole('button', { name: 'One', exact: true }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByTestId('drag-overlay')).toBeVisible()
  await page.keyboard.press('ArrowDown')
  // Two moves up into One's slot once the keyboard drag is over it.
  await expect.poll(async () => (await two.boundingBox())!.y).toBeLessThan(twoBefore.y - 20)
  await page.keyboard.press('Space')
  await expect.poll(() => cardTitles(page, 'To do')).toEqual(['Two', 'One', 'Three'])
  await page.reload()
  await expect.poll(() => cardTitles(page, 'To do')).toEqual(['Two', 'One', 'Three'])
})

const columnOrder = (page: Page) =>
  page.getByRole('region').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))

test('columns reorder by dragging the handle', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signUp(page, 'Column Drag Owner')
  await createTeamAndBoard(page)
  const handle = await box(page.getByRole('button', { name: 'Move column Done' }))
  const todo = await box(page.getByRole('region', { name: 'To do' }))
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await page.mouse.down()
  await page.mouse.move(handle.x + handle.width / 2 - 10, handle.y + handle.height / 2, { steps: 3 })
  await page.mouse.move(todo.x + 20, todo.y + 40, { steps: 20 })
  await page.mouse.up()
  await expect.poll(() => columnOrder(page)).toEqual(['Done', 'To do', 'In progress'])
  await page.reload()
  await expect.poll(() => columnOrder(page)).toEqual(['Done', 'To do', 'In progress'])
})

test('columns reorder from the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signUp(page, 'Column Keys Owner')
  await createTeamAndBoard(page)
  for (const [column, title] of [['To do', 'Alpha'], ['In progress', 'Beta'], ['Done', 'Gamma']] as const) {
    await addCard(page, column, title)
  }
  const doing = page.getByRole('region', { name: 'In progress' })
  const doingBefore = await box(doing)
  await page.getByRole('button', { name: 'Move column To do' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByTestId('column-drag-overlay')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  // In progress moves left into To do's slot once the keyboard drag is over it.
  await expect.poll(async () => (await doing.boundingBox())!.x).toBeLessThan(doingBefore.x - 100)
  await page.keyboard.press('Space')
  await expect.poll(() => columnOrder(page)).toEqual(['In progress', 'To do', 'Done'])
  await page.reload()
  await expect.poll(() => columnOrder(page)).toEqual(['In progress', 'To do', 'Done'])
})

test('the column handle does not start card drags and a card drag does not move columns', async ({ page }) => {
  await threeCards(page, 'Mixed Drag Owner')
  const doing = await box(page.getByRole('region', { name: 'In progress' }).getByTestId('column-scroll'))
  await grab(page, page.getByRole('button', { name: 'One', exact: true }))
  await page.mouse.move(doing.x + doing.width / 2, doing.y + 40, { steps: 15 })
  await expect(page.getByTestId('drag-overlay')).toBeVisible()
  await expect(page.getByTestId('column-drag-overlay')).toHaveCount(0)
  await page.mouse.up()
  await expect.poll(() => cardTitles(page, 'In progress')).toEqual(['One'])
  await page.reload()
  await expect.poll(() => cardTitles(page, 'In progress')).toEqual(['One'])
  expect(await columnOrder(page)).toEqual(['To do', 'In progress', 'Done'])

  // A column drag shows the column ghost, not a card.
  const handle = await box(page.getByRole('button', { name: 'Move column To do' }))
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await page.mouse.down()
  await page.mouse.move(handle.x + handle.width / 2 + 10, handle.y + handle.height / 2, { steps: 3 })
  await expect(page.getByTestId('column-drag-overlay')).toBeVisible()
  await expect(page.getByTestId('drag-overlay')).toHaveCount(0)
  await page.mouse.up()
  await expect.poll(() => columnOrder(page)).toEqual(['To do', 'In progress', 'Done'])
  expect(await cardTitles(page, 'To do')).toEqual(['Two', 'Three'])
})
