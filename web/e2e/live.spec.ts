import { expect, test, type Page } from '@playwright/test'
import { inviteAndJoin, signUp } from './helpers'

// Owner (a) and member (b) on one board, each in their own browser context.
async function twoWindows(page: Page, browser: import('@playwright/test').Browser) {
  await signUp(page, 'Live Owner')
  await page.getByRole('button', { name: 'Create team' }).click()
  await page.getByLabel('Team name').fill('Signal Team')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Signal Team' }).click()
  await expect(page).toHaveURL(/\/teams\/[0-9a-f-]{36}$/)
  const teamId = page.url().split('/').pop()!
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Board name').fill('Signal Board')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Signal Board' }).click()
  await expect(page.getByRole('region', { name: 'Done' })).toBeVisible()

  const context = await browser.newContext()
  const member = await context.newPage()
  await signUp(member, 'Live Member')
  await inviteAndJoin(page, teamId, 'member', member)
  await member.getByRole('link', { name: 'Signal Board' }).click()
  await expect(member.getByRole('region', { name: 'To do' })).toBeVisible()
  await page.goto(member.url())
  await expect(page.getByRole('region', { name: 'To do' })).toBeVisible()
  return { member, context }
}

async function addCard(page: Page, title: string) {
  const todo = page.getByRole('region', { name: 'To do' })
  await todo.getByRole('button', { name: 'Add card' }).click()
  await todo.getByLabel('Card title').fill(title)
  await todo.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(todo.getByRole('button', { name: title, exact: true })).toBeVisible()
}

test('opening Add card in one window shows a skeleton in the other, replaced by the card', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  const todo = page.getByRole('region', { name: 'To do' })
  await todo.getByRole('button', { name: 'Add card' }).click()
  const skeleton = member.getByRole('region', { name: 'To do' }).getByTestId('live-skeleton')
  await expect(skeleton).toHaveText('Live Owner is adding a card')
  await todo.getByLabel('Card title').fill('Skeleton card')
  await todo.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(skeleton).toHaveCount(0)
  await expect(member.getByRole('button', { name: 'Skeleton card', exact: true })).toBeVisible()
  await context.close()
})

test('dragging a card shows "moving this" on the other side', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  await addCard(page, 'Skeleton card')
  const card = page.getByRole('region', { name: 'To do' }).getByRole('button', { name: 'Skeleton card', exact: true })
  const from = (await card.boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10, { steps: 3 })

  const tag = member.getByTestId('live-tag')
  await expect(tag).toHaveText('Live Owner is moving this')
  // The tag is a sibling of the card button, so the button keeps its name.
  await expect(member.getByRole('button', { name: 'Skeleton card', exact: true })).toBeVisible()

  const to = (await page.getByRole('region', { name: 'Done' }).boundingBox())!
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 })
  await page.mouse.up()
  await expect(tag).toHaveCount(0)
  await expect(member.getByRole('region', { name: 'Done' }).getByRole('button', { name: 'Skeleton card', exact: true })).toBeVisible()
  await context.close()
})

test('a closed window does not leave a stuck skeleton', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  await page.getByRole('region', { name: 'To do' }).getByRole('button', { name: 'Add card' }).click()
  const skeleton = member.getByTestId('live-skeleton')
  await expect(skeleton).toHaveText('Live Owner is adding a card')
  await page.close()
  await expect(skeleton).toHaveCount(0, { timeout: 10_000 })
  await context.close()
})

test('a card button keeps its accessible name while tagged', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  await addCard(page, 'Skeleton card')
  const card = page.getByRole('region', { name: 'To do' }).getByRole('button', { name: 'Skeleton card', exact: true })
  const from = (await card.boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10, { steps: 3 })
  await expect(member.getByTestId('live-tag')).toHaveText('Live Owner is moving this')
  await expect(member.getByRole('button', { name: 'Skeleton card', exact: true })).toBeVisible()
  await expect(member.getByTestId('card')).toHaveText('Skeleton card')
  await page.mouse.up()
  await context.close()
})
