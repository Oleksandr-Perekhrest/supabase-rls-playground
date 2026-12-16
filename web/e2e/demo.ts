import { expect, type Page } from '@playwright/test'

export async function demoLogin(
  page: Page,
  who: 'Alice (owner)' | 'Bob (member)' | 'Victor (viewer)' | 'Eve (outsider)',
): Promise<void> {
  await page.goto('/')
  await page.getByRole('button', { name: `Log in as ${who}` }).click()
  await expect(page).toHaveURL(/\/boards\/[0-9a-f-]{36}$/)
}
