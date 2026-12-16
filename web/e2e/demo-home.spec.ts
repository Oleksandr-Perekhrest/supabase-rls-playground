import { expect, test } from '@playwright/test'
import { demoLogin } from './demo'
import { signUp } from './helpers'

for (const who of ['Alice (owner)', 'Bob (member)', 'Victor (viewer)'] as const) {
  test(`${who} lands on Product Launch`, async ({ page }) => {
    await demoLogin(page, who)
    await expect(page.getByRole('heading', { name: 'Product Launch' })).toBeVisible()
  })
}

test('Eve lands on Ideas', async ({ page }) => {
  await demoLogin(page, 'Eve (outsider)')
  await expect(page.getByRole('heading', { name: 'Ideas' })).toBeVisible()
})

test('a regular user visiting /demo ends at /teams', async ({ page }) => {
  await signUp(page, 'Carol')
  await page.goto('/demo')
  await expect(page).toHaveURL(/\/teams$/)
})
