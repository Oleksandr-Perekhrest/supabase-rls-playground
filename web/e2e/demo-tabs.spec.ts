import { expect, test } from '@playwright/test'
import { demoLogin } from './demo'
import { signUp } from './helpers'

test('two demo users in two tabs stay independent', async ({ context }) => {
  const regular = await context.newPage()
  await signUp(regular, 'Regular Tab')

  const a = await context.newPage()
  await demoLogin(a, 'Alice (owner)')
  const b = await context.newPage()
  await demoLogin(b, 'Eve (outsider)')

  await expect(b.getByRole('link', { name: "Eve's Side Project" })).toBeVisible()
  await expect(b.getByRole('link', { name: 'Acme Demo Team' })).toHaveCount(0)

  // Live check first: a shared storageKey would switch A through the BroadcastChannel without a reload.
  await expect(a.getByRole('button', { name: 'Account: Alice' })).toBeVisible()
  await a.getByRole('link', { name: 'Acme Demo Team' }).click()
  await expect(a.getByRole('button', { name: 'Account: Alice' })).toBeVisible()
  await a.goto('/teams')
  await expect(a.getByRole('link', { name: 'Acme Demo Team' })).toBeVisible()
  await a.reload()
  await expect(a.getByRole('button', { name: 'Account: Alice' })).toBeVisible()
  await expect(a.getByRole('link', { name: 'Acme Demo Team' })).toBeVisible()

  const logout = b.waitForRequest((r) => /\/auth\/v1\/logout\?scope=local/.test(r.url()))
  await b.getByRole('button', { name: 'Account' }).click()
  await b.getByRole('menuitem', { name: 'Log out' }).click()
  await logout

  await a.reload()
  await expect(a.getByRole('button', { name: 'Account: Alice' })).toBeVisible()

  await regular.reload()
  await expect(regular.getByRole('button', { name: 'Account: Regular Tab' })).toBeVisible()
})

test('signing up from a demo tab (without logging out) moves the tab back to a regular session', async ({ page }) => {
  await demoLogin(page, 'Bob (member)')
  // No logout: the signup page itself must leave demo mode before a regular session is created.
  await signUp(page, 'Tab Convert')
  await expect(page.getByRole('button', { name: 'Account: Tab Convert' })).toBeVisible()

  const storage = await page.evaluate(() => ({
    session: Object.keys(sessionStorage),
    local: Object.keys(localStorage),
  }))
  expect(storage.session).not.toContain('demo-tab-id')
  expect(storage.session.filter((k) => k.startsWith('sb-demo-'))).toEqual([])
  expect(storage.local.some((k) => /^sb-.+-auth-token$/.test(k))).toBe(true)

  // The regular session survives a reload, i.e. it really lives in localStorage.
  await page.reload()
  await expect(page.getByRole('button', { name: 'Account: Tab Convert' })).toBeVisible()
})
