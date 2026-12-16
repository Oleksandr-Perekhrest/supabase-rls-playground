import { expect, test } from '@playwright/test'
import { signUp } from './helpers'

test('every signed-in page has a way back up', async ({ page }) => {
  await signUp(page, 'Nav User')
  await page.getByRole('button', { name: 'Create team' }).click()
  await page.getByLabel('Team name').fill('Nav Team')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Nav Team' }).click()
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Board name').fill('Nav Board')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Nav Board' }).click()
  await expect(page.getByRole('heading', { name: 'Nav Board' })).toBeVisible()

  const trail = page.getByRole('navigation', { name: 'Breadcrumb' })
  await trail.getByRole('link', { name: 'Nav Team' }).click()
  await expect(page).toHaveURL(/\/teams\/[0-9a-f-]{36}$/)

  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Team settings: Nav Team' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to Nav Team' }).click()
  await expect(page).toHaveURL(/\/teams\/[0-9a-f-]{36}$/)

  await page.getByRole('banner').getByRole('link', { name: 'Team Kanban' }).click()
  await expect(page).toHaveURL(/\/teams$/)
})

test('login page links back to the landing page', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('link', { name: 'Back to the demo' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { name: 'Team Kanban' })).toBeVisible()
})

test('public board banner for logged-out visitors', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'View a public demo board' }).click()
  await expect(page.getByText('RLS for the anon role lets you read only.')).toBeVisible()
  await page.getByRole('link', { name: 'Back to the landing page' }).click()
  await expect(page).toHaveURL(/\/$/)
})
