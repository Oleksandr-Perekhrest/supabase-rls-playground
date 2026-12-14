import { expect, test, type Page } from '@playwright/test'
import { signUp } from './helpers'

async function createTeam(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Create team' }).click()
  await page.getByLabel('Team name').fill(name)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.getByRole('link', { name })).toBeVisible()
}

async function openSettings(page: Page, teamName: string): Promise<void> {
  await page.getByRole('link', { name: teamName }).click()
  await expect(page.getByRole('heading', { name: teamName })).toBeVisible()
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Members' })).toBeVisible()
}

test('create a team and see yourself as owner', async ({ page }) => {
  await signUp(page, 'Teams Owner')
  await createTeam(page, 'QA Team')
  await openSettings(page, 'QA Team')
  await expect(page.getByLabel('Role for Teams Owner')).toHaveValue('owner')
})

test('rename a team', async ({ page }) => {
  await signUp(page, 'Rename Owner')
  await createTeam(page, 'QA Team')
  await openSettings(page, 'QA Team')
  await page.getByLabel('Team name').fill('QA Team 2')
  await page.getByRole('button', { name: 'Rename team' }).click()
  await expect(page.getByRole('heading', { name: 'Team settings: QA Team 2' })).toBeVisible()
  await page.goto('/teams')
  await expect(page.getByRole('link', { name: 'QA Team 2' })).toBeVisible()
})

test('create and revoke an invite', async ({ page }) => {
  await signUp(page, 'Invite Owner')
  await createTeam(page, 'QA Team')
  await openSettings(page, 'QA Team')
  await page.getByLabel('Invite role').selectOption('viewer')
  await page.getByRole('button', { name: 'Create invite' }).click()
  await expect(page.getByLabel('Invite link')).toHaveValue(/\/invite\/[0-9a-f]{48}$/)
  await page.getByRole('button', { name: 'Revoke' }).click()
  await expect(page.getByLabel('Invite link')).toHaveCount(0)
})

test('the only owner cannot leave the team', async ({ page }) => {
  await signUp(page, 'Leave Owner')
  await createTeam(page, 'QA Team')
  await openSettings(page, 'QA Team')
  await page.getByRole('button', { name: 'Leave team' }).click()
  await expect(page.getByRole('alert')).toContainText('a team must keep at least one owner')
})

test('delete a team', async ({ page }) => {
  await signUp(page, 'Delete Owner')
  await createTeam(page, 'QA Team')
  await openSettings(page, 'QA Team')
  await page.getByRole('button', { name: 'Delete team' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete team' }).click()
  await expect(page).toHaveURL(/\/teams$/)
  await expect(page.getByRole('link', { name: 'QA Team' })).toHaveCount(0)
})
