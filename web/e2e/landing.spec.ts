import { expect, test } from '@playwright/test'
import { demoLogin } from './demo'

test('landing page shows the pitch and demo logins', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Team Kanban' })).toBeVisible()
  await expect(page.getByText('A team Kanban board that demonstrates Supabase Row Level Security.')).toBeVisible()
  for (const who of ['Alice (owner)', 'Bob (member)', 'Victor (viewer)', 'Eve (outsider)']) {
    await expect(page.getByRole('button', { name: `Log in as ${who}`, exact: true })).toBeVisible()
  }
  await expect(page.getByRole('link', { name: 'Sign up' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Log in', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'View the code on GitHub' })).toBeVisible()
})

test('demo login as Victor, then log out returns to the landing page', async ({ page }) => {
  await demoLogin(page, 'Victor (viewer)')
  await expect(page.getByRole('link', { name: 'Acme Demo Team' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Account: Victor' })).toBeVisible()
  await page.getByRole('button', { name: 'Account' }).click()
  await page.getByRole('menuitem', { name: 'Log out' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { name: 'Team Kanban' })).toBeVisible()
  await page.goto('/teams')
  await expect(page).toHaveURL(/\/login/)
})

test('the four demo gates share one row on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const boxes: { x: number; y: number; width: number; height: number }[] = []
  for (const who of ['Alice (owner)', 'Bob (member)', 'Victor (viewer)', 'Eve (outsider)']) {
    const box = await page.getByRole('button', { name: `Log in as ${who}`, exact: true }).boundingBox()
    expect(box).not.toBeNull()
    boxes.push(box!)
  }
  const [first, ...rest] = boxes
  for (const b of rest) {
    expect(Math.abs(b.y - first!.y)).toBeLessThanOrEqual(2)
    expect(Math.abs(b.width - first!.width)).toBeLessThanOrEqual(2)
  }
  // The product mark is not a heading: exactly one heading is named Team Kanban, and it is the only h1.
  await expect(page.getByRole('heading', { name: 'Team Kanban', exact: true })).toHaveCount(1)
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
})
