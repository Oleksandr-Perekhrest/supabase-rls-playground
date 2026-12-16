import { expect, test, type Page } from '@playwright/test'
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
  await page.getByLabel('Display name', { exact: true }).fill('Renamed')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: 'Account' })).toContainText('Renamed')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Account' })).toContainText('Renamed')
})

test('focus returns to the Account button after the display-name dialog and the panel toggle', async ({ page }) => {
  await signUp(page, 'Focus E2E')
  const account = page.getByRole('button', { name: 'Account' })
  await account.click()
  await page.getByRole('menuitem', { name: 'Edit display name' }).click()
  await page.getByRole('dialog', { name: 'Edit display name' }).getByRole('button', { name: 'Cancel' }).click()
  await expect(account).toBeFocused()

  await account.click()
  await page.getByRole('menuitem', { name: 'Edit display name' }).click()
  await page.keyboard.press('Escape')
  await expect(account).toBeFocused()

  await account.click()
  await page.getByRole('menuitem', { name: /RLS panel/ }).click()
  await expect(account).toBeFocused()
})

// Records whether `secrets` ever appear in the DOM, so a one-frame flash of cached data is caught.
async function watchForText(page: Page, secrets: string[]): Promise<void> {
  await page.evaluate((list) => {
    const w = window as unknown as { __leaked: string[] }
    w.__leaked = []
    const check = () => {
      const text = document.body.textContent ?? ''
      for (const s of list) if (text.includes(s) && !w.__leaked.includes(s)) w.__leaked.push(s)
    }
    new MutationObserver(check).observe(document.body, { subtree: true, childList: true, characterData: true })
    check()
  }, secrets)
}

async function leaked(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __leaked: string[] }).__leaked)
}

async function submitLogin(page: Page, email: string, password: string): Promise<void> {
  // Fill the form the redirect landed on (a fresh goto('/login') would drop ?next= and reload the SPA).
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
}

test("the next user in the same tab never sees the previous user's board", async ({ page, browser }) => {
  const otherCtx = await browser.newContext()
  try {
    const other = await signUp(await otherCtx.newPage(), 'Next User')

    await signUp(page, 'Previous User')
    await page.getByRole('button', { name: 'Create team' }).click()
    await page.getByLabel('Team name').fill('Secret Team A')
    await page.getByRole('button', { name: 'Create', exact: true }).click()
    await page.getByRole('link', { name: 'Secret Team A' }).click()
    await page.getByRole('button', { name: 'New board' }).click()
    await page.getByLabel('Board name').fill('Secret Board A')
    await page.getByRole('button', { name: 'Create', exact: true }).click()
    await page.getByRole('link', { name: 'Secret Board A' }).click()
    const region = page.getByRole('region', { name: 'To do' })
    await region.getByRole('button', { name: 'Add card' }).click()
    await region.getByLabel('Card title').fill('Secret Card A')
    await region.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(region.getByRole('button', { name: 'Secret Card A' })).toBeVisible()
    const boardPath = new URL(page.url()).pathname

    await logOut(page)
    await expect(page).toHaveURL(/\/login\?next=/)
    await watchForText(page, ['Secret Team A', 'Secret Board A', 'Secret Card A'])
    await submitLogin(page, other.email, other.password)

    await expect(page).toHaveURL(new RegExp(`${boardPath}$`))
    await expect(page.getByText('Board not found, or you do not have access.')).toBeVisible()
    await expect(page.getByText('Secret Card A')).toHaveCount(0)
    await expect(page.getByText('Secret Board A')).toHaveCount(0)
    expect(await leaked(page)).toEqual([])
  } finally {
    await otherCtx.close()
  }
})

test("the next user in the same tab never sees the previous user's team list", async ({ page, browser }) => {
  const otherCtx = await browser.newContext()
  try {
    const other = await signUp(await otherCtx.newPage(), 'Next Lister')

    await signUp(page, 'Previous Lister')
    await page.getByRole('button', { name: 'Create team' }).click()
    await page.getByLabel('Team name').fill('Secret List Team')
    await page.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(page.getByRole('link', { name: 'Secret List Team' })).toBeVisible()

    await logOut(page)
    await expect(page).toHaveURL(/\/login\?next=%2Fteams$/)
    await watchForText(page, ['Secret List Team'])
    await submitLogin(page, other.email, other.password)

    await expect(page).toHaveURL(/\/teams$/)
    await expect(page.getByRole('heading', { name: 'Your teams' })).toBeVisible()
    await expect(page.getByText('Secret List Team')).toHaveCount(0)
    expect(await leaked(page)).toEqual([])
  } finally {
    await otherCtx.close()
  }
})

test('sign up offers GitHub', async ({ page }) => {
  await page.goto('/signup')
  await expect(page.getByRole('button', { name: 'Continue with GitHub' })).toBeVisible()
  await expect(page.getByText('GitHub login is not configured here')).toBeVisible()
})
