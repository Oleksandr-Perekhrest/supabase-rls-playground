import { expect, test } from '@playwright/test'
import { demoLogin } from './demo'
import { signUp } from './helpers'

test('demo user switches identity from the account menu', async ({ page }) => {
  await demoLogin(page, 'Bob (member)')
  await page.getByRole('button', { name: /^Account: Bob/ }).click()
  await expect(page.getByRole('menuitem', { name: /^Switch to Bob/ })).toHaveCount(0)
  await expect(page.getByRole('menuitem', { name: 'Switch to Alice (owner)' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Switch to Victor (viewer)' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Edit display name' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Log out' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Show RLS panel' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Switch demo user' })).toHaveCount(0)
  await page.getByRole('menuitem', { name: 'Switch to Victor (viewer)' }).click()
  await expect(page.getByRole('button', { name: /^Account: Victor/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Product Launch' })).toBeVisible()
})

test('the account trigger shows name and role in one element', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await demoLogin(page, 'Alice (owner)')
  await expect(page.getByRole('heading', { name: 'Product Launch' })).toBeVisible()
  const trigger = page.getByRole('button', { name: /^Account: Alice/ })
  await expect(trigger).toContainText('Alice')
  await expect(trigger).toContainText('owner')
  await expect(page.getByRole('banner').getByText('Alice')).toHaveCount(1)
})

test('at 375px the account trigger shows only the initial', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await demoLogin(page, 'Alice (owner)')
  const trigger = page.getByRole('button', { name: /^Account: Alice/ })
  await expect(trigger).toBeVisible()
  await expect(trigger.getByText('Alice', { exact: true })).toBeHidden()
  await expect(trigger.locator('[data-initial="A"]')).toBeVisible()
})

test('route trail links back to the team', async ({ page }) => {
  await demoLogin(page, 'Bob (member)')
  await page.getByRole('link', { name: 'Acme Demo Team' }).click()
  await page.getByRole('link', { name: 'Product Launch' }).click()
  await expect(page.getByRole('heading', { name: 'Product Launch' })).toBeVisible()
  const trail = page.getByRole('navigation', { name: 'Breadcrumb' })
  await expect(trail.getByText('Product Launch')).toHaveAttribute('aria-current', 'page')
  await trail.getByRole('link', { name: 'Acme Demo Team' }).click()
  await expect(page).toHaveURL(/\/teams\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: 'Acme Demo Team' })).toBeVisible()
})

test('theme toggle persists', async ({ page }) => {
  await signUp(page, 'Theme User')
  const html = page.locator('html')
  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await expect(html).toHaveAttribute('data-theme', 'light')
})

test('no stored theme follows the system', async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: 'dark' })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await context.close()
})

test('unknown route shows a way back', async ({ page }) => {
  await page.goto('/nope')
  await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible()
  await page.getByRole('link', { name: 'Go to the landing page' }).click()
  await expect(page).toHaveURL(/\/$/)
})

test('a long board name does not push the account trigger off-screen', async ({ page }) => {
  await signUp(page, 'Long Name Owner')
  await page.getByRole('button', { name: 'Create team' }).click()
  await page.getByLabel('Team name').fill('Long Team')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Long Team' }).click()
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Board name').fill('x'.repeat(80))
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'x'.repeat(80) }).click()
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible()
  const box = await page.getByRole('button', { name: /^Account/ }).boundingBox()
  const viewport = page.viewportSize()!
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width)
})

test('no access claim is made while the members load', async ({ page }) => {
  let release: () => void = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let seen = false
  await page.route('**/rest/v1/team_members*', async (route) => {
    seen = true
    await gate
    await route.continue()
  })
  await demoLogin(page, 'Bob (member)')
  await expect(page.getByRole('heading', { name: 'Product Launch' })).toBeVisible()
  await expect.poll(() => seen).toBe(true)
  await expect(page.getByRole('complementary', { name: 'RLS demo panel' })).toBeVisible()
  await expect(page.getByText(/not a member/i)).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Account: Bob/ })).not.toContainText('member')
  await expect(page.getByText("You're not in this team")).toHaveCount(0)
  await expect(page.getByText(/you cannot$/)).toHaveCount(0)
  release()
  await expect(page.getByRole('button', { name: /^Account: Bob/ })).toContainText('member')
  await expect(page.getByText(/^As Bob.*\(member\) you cannot/)).toBeVisible()
  await expect(page.getByText(/not a member/i)).toHaveCount(0)
})

test('demo mark logs out and returns to the start', async ({ page }) => {
  await demoLogin(page, 'Bob (member)')
  await page.getByRole('button', { name: 'Team Kanban: log out and return to the start' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('button', { name: 'Log in as Bob (member)' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Account' })).toHaveCount(0)
})

test('side panel can be hidden and reopened', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await demoLogin(page, 'Bob (member)')
  const panel = page.getByRole('complementary', { name: 'RLS demo panel' })
  await expect(panel).toBeVisible()
  await page.getByRole('button', { name: 'Hide side panel' }).click()
  await expect(panel).toHaveCount(0)
  await expect(page.getByRole('complementary', { name: 'Activity' })).toHaveCount(0)
  const tab = page.getByRole('button', { name: /^Show side panel/ })
  await expect(tab).toBeFocused()
  await expect(page.getByRole('button', { name: /^(RLS & activity|Activity)$/ })).toHaveCount(0)

  await page.reload()
  await expect(tab).toBeVisible()
  await expect(panel).toHaveCount(0)
  await expect(tab).not.toBeFocused()

  await tab.click()
  await expect(panel).toBeVisible()
  const hide = page.getByRole('button', { name: 'Hide side panel' })
  await expect(hide).toBeFocused()
  const hideBox = await hide.boundingBox()
  const railBox = await page.getByTestId('rail').boundingBox()
  expect(hideBox?.width).toBe(28)
  expect(hideBox?.height).toBe(72)
  expect(Math.abs(hideBox!.x + hideBox!.width - railBox!.x)).toBeLessThanOrEqual(1)

  await page.reload()
  await expect(panel).toBeVisible()
  await expect(page.getByRole('button', { name: 'Hide side panel' })).not.toBeFocused()
})

test('Show RLS panel brings back a hidden rail', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signUp(page, 'Rail User')
  await page.evaluate(() => localStorage.setItem('side-panel-hidden', '1'))
  await page.reload()
  await page.getByRole('button', { name: /^Account:/ }).click()
  await page.getByRole('menuitem', { name: 'Show RLS panel' }).click()
  await expect(page.getByRole('complementary', { name: 'RLS demo panel' })).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('side-panel-hidden'))).toBeNull()
})
