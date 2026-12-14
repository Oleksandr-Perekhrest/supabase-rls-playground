import { expect, test, type Page } from '@playwright/test'
import { inviteAndJoin, signUp } from './helpers'

test('board changes and activity reach another member live', async ({ page, browser }) => {
  await signUp(page, 'Live Owner')
  await page.getByRole('button', { name: 'Create team' }).click()
  await page.getByLabel('Team name').fill('Live Team')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Live Team' }).click()
  await expect(page).toHaveURL(/\/teams\/[0-9a-f-]{36}$/)
  const teamId = page.url().split('/').pop()!
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Board name').fill('Live Board')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Live Board' }).click()
  await expect(page.getByRole('region', { name: 'Done' })).toBeVisible()

  const memberContext = await browser.newContext()
  const member: Page = await memberContext.newPage()
  await signUp(member, 'Live Member')
  await inviteAndJoin(page, teamId, 'member', member)
  await member.getByRole('link', { name: 'Live Board' }).click()
  await expect(member.getByRole('region', { name: 'To do' })).toBeVisible()
  await page.goto(member.url())
  await expect(page.getByRole('region', { name: 'To do' })).toBeVisible()

  const ownerTodo = page.getByRole('region', { name: 'To do' })
  await ownerTodo.getByRole('button', { name: 'Add card' }).click()
  await ownerTodo.getByLabel('Card title').fill('Live')
  await ownerTodo.getByRole('button', { name: 'Add', exact: true }).click()

  const memberCard = member.getByRole('region', { name: 'To do' }).getByRole('button', { name: 'Live' })
  await expect(memberCard).toBeVisible()

  const from = (await memberCard.boundingBox())!
  const to = (await member.getByRole('region', { name: 'Done' }).boundingBox())!
  await member.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await member.mouse.down()
  await member.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 })
  await member.mouse.up()

  await expect(page.getByRole('region', { name: 'Done' }).getByRole('button', { name: 'Live' })).toBeVisible()
  await expect(page.getByRole('complementary', { name: 'Activity' })).toContainText('moved "Live" from To do to Done')
  await memberContext.close()
})
