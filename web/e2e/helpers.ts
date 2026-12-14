import { randomUUID } from 'node:crypto'
import { expect, type Page } from '@playwright/test'

export async function signUp(page: Page, displayName: string): Promise<{ email: string; password: string }> {
  const email = `e2e-${randomUUID()}@test.local`
  const password = 'e2e-password-1'
  await page.goto('/signup')
  await page.getByLabel('Display name').fill(displayName)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/teams$/)
  return { email, password }
}

export async function logIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
}

export async function logOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Account' }).click()
  await page.getByRole('menuitem', { name: 'Log out' }).click()
  await expect(page).toHaveURL(/\/login/)
}

export async function createInviteLink(ownerPage: Page, teamId: string, role: 'member' | 'viewer'): Promise<string> {
  await ownerPage.goto(`/teams/${teamId}/settings`)
  await ownerPage.getByLabel('Invite role').selectOption(role)
  const links = ownerPage.getByLabel('Invite link')
  const before = await links.count()
  await ownerPage.getByRole('button', { name: 'Create invite' }).click()
  await expect(links).toHaveCount(before + 1)
  // Invites are ordered by created_at, so the newest link is the last one.
  const link = links.last()
  await expect(link).toHaveValue(/\/invite\/[0-9a-f]{48}$/)
  return link.inputValue()
}

export async function inviteAndJoin(
  ownerPage: Page,
  teamId: string,
  role: 'member' | 'viewer',
  joinerPage: Page,
): Promise<void> {
  const link = await createInviteLink(ownerPage, teamId, role)
  await joinerPage.goto(link)
  await joinerPage.getByRole('button', { name: 'Join team' }).click()
  await expect(joinerPage).toHaveURL(new RegExp(`/teams/${teamId}$`))
}
