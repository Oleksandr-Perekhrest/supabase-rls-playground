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
