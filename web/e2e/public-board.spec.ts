import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { adminClient } from './admin'
import { addCard } from './cards'
import { demoLogin } from './demo'
import { signUp } from './helpers'

const NOT_PUBLIC = 'This board is not public, or it does not exist.'

test('publish, view anonymously, unpublish', async ({ page, browser }) => {
  const s = randomUUID().slice(0, 8)
  const owner = `Pub Owner ${s}`
  await signUp(page, owner)
  await page.getByRole('button', { name: 'Create team' }).click()
  await page.getByLabel('Team name').fill(`Pub Team ${s}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: `Pub Team ${s}` }).click()
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Board name').fill(`Pub ${s}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: `Pub ${s}` }).click()
  await expect(page.getByRole('heading', { name: `Pub ${s}` })).toBeVisible()

  await addCard(page, 'To do', `Visible ${s}`)
  await page.getByRole('button', { name: `Visible ${s}` }).click()
  const dialog = page.getByRole('dialog', { name: `Visible ${s}` })
  await dialog.getByLabel('Assignee').selectOption({ label: owner })
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: `Visible ${s}` }).click()
  await page.getByRole('dialog', { name: `Visible ${s}` }).getByLabel('Add a comment').fill(`hello ${s}`)
  await page.getByRole('dialog', { name: `Visible ${s}` }).getByRole('button', { name: 'Comment' }).click()
  await expect(page.getByRole('dialog', { name: `Visible ${s}` })).toContainText(`hello ${s}`)
  // The draft clears only after the refetch; closing before that would rightly ask to discard it.
  await expect(page.getByRole('dialog', { name: `Visible ${s}` }).getByLabel('Add a comment')).toHaveValue('')
  await page.getByRole('dialog', { name: `Visible ${s}` }).getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: 'Board menu' }).click()
  await page.getByRole('menuitem', { name: 'Make board public' }).click()
  await expect(page.getByText('Public', { exact: true })).toBeVisible()
  const link = page.getByLabel('Public link')
  await expect(link).toHaveValue(/\/public\/boards\/[0-9a-f-]{36}$/)
  const url = await link.inputValue()

  const admin = adminClient()
  const { data: ownerRow, error: ownerErr } = await admin.from('profiles').select('id').eq('display_name', owner).single()
  expect(ownerErr).toBeNull()
  const AVATAR = 'https://avatars.githubusercontent.com/u/9919?v=4'
  const setAvatar = async (value: string) => {
    const { error } = await admin.from('profiles').update({ avatar_url: value }).eq('id', ownerRow!.id)
    expect(error).toBeNull()
  }
  await setAvatar(AVATAR)

  const ctx = await browser.newContext()
  const anon = await ctx.newPage()
  const requests: string[] = []
  anon.on('request', (r) => requests.push(r.url()))
  await anon.goto(url)
  await expect(anon.getByText('Public board — read-only view. Anyone with this link can see it.')).toBeVisible()
  const col = anon.getByRole('region', { name: 'To do' })
  await expect(col.getByRole('button', { name: `Visible ${s}` })).toContainText(owner)
  await col.getByRole('button', { name: `Visible ${s}` }).click()
  const card = anon.getByRole('dialog', { name: `Visible ${s}` })
  await expect(card.getByText(`Assignee: ${owner}`)).toBeVisible()
  await expect(card.getByRole('region', { name: 'Comments' })).toContainText(`hello ${s}`)
  await expect(card.getByRole('region', { name: 'Comments' })).toContainText(owner)
  await expect(anon.locator(`img[src="${AVATAR}"]`)).toHaveCount(3)
  // The count is visible to anon, and a new comment bumps it live (anon gets no activity_log rows).
  await expect(col.getByRole('button', { name: `Visible ${s}` })).toContainText('1 comment')
  await page.getByRole('button', { name: `Visible ${s}` }).click()
  const ownerDialog = page.getByRole('dialog', { name: `Visible ${s}` })
  await ownerDialog.getByLabel('Add a comment').fill(`second ${s}`)
  await ownerDialog.getByRole('button', { name: 'Comment', exact: true }).click()
  await expect(ownerDialog.getByLabel('Add a comment')).toHaveValue('')
  await ownerDialog.getByRole('button', { name: 'Close' }).click()
  await expect(col.getByRole('button', { name: `Visible ${s}` })).toContainText('2 comments')
  // A non-https avatar URL is never rendered.
  await setAvatar('javascript:alert(1)')
  await anon.reload()
  const reloaded = anon.getByRole('dialog', { name: `Visible ${s}` })
  await expect(anon.getByRole('region', { name: 'To do' }).getByRole('button', { name: `Visible ${s}` })).toContainText(owner)
  await expect(reloaded.getByText(`Assignee: ${owner}`)).toBeVisible()
  await expect(reloaded.getByRole('region', { name: 'Comments' })).toContainText(`hello ${s}`)
  await expect(reloaded.getByRole('region', { name: 'Comments' })).toContainText(owner)
  await expect(anon.locator('main img')).toHaveCount(0)
  await expect(anon.getByRole('complementary', { name: 'Activity' })).toHaveCount(0)
  await expect(anon.getByRole('region', { name: 'Attachments' })).toHaveCount(0)
  await expect(anon.getByRole('button', { name: 'Add card' })).toHaveCount(0)
  expect(requests.filter((u) => /\/rest\/v1\/(team_members|activity_log)|\/storage\/v1\//.test(u))).toEqual([])

  await page.getByRole('button', { name: 'Board menu' }).click()
  await page.getByRole('menuitem', { name: 'Make board private' }).click()
  await expect(page.getByText('Public', { exact: true })).toHaveCount(0)
  await anon.reload()
  await expect(anon.getByText(NOT_PUBLIC)).toBeVisible()
  await anon.goto('/public/boards/00000000-0000-0000-0000-000000000000')
  await expect(anon.getByText(NOT_PUBLIC)).toBeVisible()
  await expect(anon.getByText('Anyone with this link can see it.')).toHaveCount(0)
  expect(requests.filter((u) => /\/rest\/v1\/(team_members|activity_log)|\/storage\/v1\//.test(u))).toEqual([])
  // A non-UUID id is not queried (no raw Postgres error).
  await anon.goto('/public/boards/not-a-uuid')
  await expect(anon.getByText(NOT_PUBLIC)).toBeVisible()
  await expect(anon.getByRole('alert')).toHaveCount(0)
  // A signed-in member can read the private board, but the public view must not show it.
  await page.goto(url)
  await expect(page.getByText(NOT_PUBLIC)).toBeVisible()
  await expect(page.getByText('Anyone with this link can see it.')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: `Pub ${s}` })).toHaveCount(0)
  await ctx.close()
})

test('a member cannot publish a board: rejected by the DB', async ({ page }) => {
  await demoLogin(page, 'Bob (member)')
  await page.getByLabel('Try forbidden actions').check()
  await page.getByRole('link', { name: 'Acme Demo Team' }).click()
  await page.getByRole('link', { name: 'Product Launch' }).click()
  await expect(page.getByRole('heading', { name: 'Product Launch' })).toBeVisible()
  await page.getByRole('button', { name: 'Board menu' }).click()
  await page.getByRole('menuitem', { name: 'Make board public' }).click()
  await expect(page.getByRole('status', { name: 'Last attempt' })).toContainText('Board visibility rule (not RLS)')
  await expect(page.getByRole('status', { name: 'Last attempt' })).toContainText(
    'RLS policy for this action (it allows you; the trigger blocked you):',
  )
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Product Launch' })).toBeVisible()
  await expect(page.getByText('Public', { exact: true })).toHaveCount(0)
})

test('landing links to the public demo board', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'View a public demo board' }).click()
  await expect(page.getByRole('heading', { name: 'Public Roadmap' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Public boards/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add card' })).toHaveCount(0)
})

test('public board has a sign bar home link', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'View a public demo board' }).click()
  await expect(page.getByRole('heading', { name: 'Public Roadmap' })).toBeVisible()
  await expect(page.locator('main')).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', /^\/login\?next=%2Fpublic%2Fboards%2F/)
  const boardUrl = page.url()
  await page.getByRole('link', { name: /Team Kanban/ }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { name: 'Team Kanban' })).toBeVisible()
  await page.goto(boardUrl)
  await expect(page.getByRole('heading', { name: 'Public Roadmap' })).toBeVisible()
})

test('signed-in visitor sees the account menu on the public board', async ({ page }) => {
  await signUp(page, 'Public Visitor')
  await page.goto('/')
  await page.getByRole('link', { name: 'View a public demo board' }).click()
  await expect(page.getByRole('heading', { name: 'Public Roadmap' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Account' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Log in' })).toHaveCount(0)
})

test('a signed-out visitor sees a member start adding a card, then the card', async ({ page, browser }) => {
  const s = randomUUID().slice(0, 8)
  await signUp(page, 'Live Owner')
  await page.getByRole('button', { name: 'Create team' }).click()
  await page.getByLabel('Team name').fill(`Live Team ${s}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: `Live Team ${s}` }).click()
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Board name').fill(`Live ${s}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: `Live ${s}` }).click()
  await expect(page.getByRole('heading', { name: `Live ${s}` })).toBeVisible()
  await page.getByRole('button', { name: 'Board menu' }).click()
  await page.getByRole('menuitem', { name: 'Make board public' }).click()
  const link = page.getByLabel('Public link')
  await expect(link).toHaveValue(/\/public\/boards\/[0-9a-f-]{36}$/)
  const url = await link.inputValue()

  const ctx = await browser.newContext()
  const anon = await ctx.newPage()
  await anon.goto(url)
  await expect(anon.getByRole('region', { name: 'To do' })).toBeVisible()

  const todo = page.getByRole('region', { name: 'To do' })
  await todo.getByRole('button', { name: 'Add card' }).click()
  const skeleton = anon.getByRole('region', { name: 'To do' }).getByTestId('live-skeleton')
  await expect(skeleton).toHaveText('Live Owner is adding a card')
  const form = page.getByRole('dialog', { name: 'New card' })
  await form.getByLabel('Title').fill(`Seen ${s}`)
  await form.getByRole('button', { name: 'Create card' }).click()
  await expect(skeleton).toHaveCount(0)
  await expect(anon.getByRole('button', { name: `Seen ${s}`, exact: true })).toBeVisible()
  await ctx.close()
})

test('a signed-out visitor on the demo public board sees the ghosts', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'View a public demo board' }).click()
  await expect(page.getByRole('heading', { name: 'Public Roadmap' })).toBeVisible()
  const here = page.getByRole('list', { name: 'On this board' })
  await expect(here).toContainText('Dan (ghost)')
  await expect(here).toContainText('Olena (ghost)')
  await expect(here.getByRole('listitem', { name: 'Dan (ghost)' })).toBeVisible()
  // Keyboard focus reveals the name.
  const dan = here.getByRole('listitem', { name: 'Dan (ghost)' })
  await expect(dan.getByTestId('presence-tooltip')).toBeHidden()
  await dan.getByRole('img').focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  await expect(dan.getByTestId('presence-tooltip')).toBeVisible()
  await expect(dan.getByTestId('presence-tooltip')).toHaveText('Dan (ghost)')
})
