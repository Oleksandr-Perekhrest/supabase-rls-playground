import { expect, test } from '@playwright/test'
import { logIn, logOut, signUp } from './helpers'

test('GitHub login is disabled when the provider is not configured', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByRole('button', { name: 'Continue with GitHub' })).toBeDisabled()
  await expect(page.getByText('GitHub login is not configured here')).toBeVisible()
})

test('sign up, log out, log in again', async ({ page }) => {
  const { email, password } = await signUp(page, 'Alice E2E')
  await expect(page.getByRole('heading', { name: 'Your teams' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Account' })).toContainText('Alice E2E')

  await logOut(page)
  await logIn(page, email, password)
  await expect(page).toHaveURL(/\/teams$/)
})

test('wrong password shows an error', async ({ page }) => {
  await logIn(page, 'nobody@test.local', 'wrong-password')
  await expect(page.getByRole('alert')).toContainText('Invalid login credentials')
})

test('signed-out visit redirects to login and back', async ({ page }) => {
  const { email, password } = await signUp(page, 'Bob E2E')
  await logOut(page)
  await page.goto('/teams')
  await expect(page).toHaveURL(/\/login\?next=%2Fteams$/)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page).toHaveURL(/\/teams$/)
})

test('edit display name persists after reload', async ({ page }) => {
  await signUp(page, 'Carol E2E')
  await page.getByRole('button', { name: 'Account' }).click()
  await page.getByRole('menuitem', { name: 'Edit display name' }).click()
  await page.getByLabel('Display name').fill('Renamed')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: 'Account' })).toContainText('Renamed')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Account' })).toContainText('Renamed')
})
