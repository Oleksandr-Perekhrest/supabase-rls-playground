import { expect, test } from '@playwright/test'
import { demoLogin } from './demo'

test.describe('two tabs side by side', () => {
  test.use({ viewport: { width: 720, height: 900 } })

  test('keep the departures line visible', async ({ page }) => {
    await demoLogin(page, 'Bob (member)')
    await page.getByRole('link', { name: 'Acme Demo Team' }).click()
    await page.getByRole('link', { name: 'Product Launch' }).click()
    await expect(page.getByRole('heading', { name: 'Product Launch' })).toBeVisible()
    await expect(page.getByRole('complementary', { name: 'RLS demo panel' })).toHaveCount(0)

    await page.getByRole('button', { name: /^Show side panel/ }).click()
    const drawer = page.getByRole('dialog', { name: 'Side panel' })
    await expect(drawer).toBeVisible()
    await drawer.getByLabel('Try forbidden actions').check()
    await page.keyboard.press('Escape')
    await expect(drawer).toHaveCount(0)

    // Seeded cards are owned by Alice; Bob is a member, so deleting is filtered by RLS.
    await page.getByTestId('card').first().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete card' }).click()
    const confirm = page.getByRole('dialog', { name: 'Delete card' })
    await confirm.getByRole('button', { name: 'Confirm delete' }).click()
    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
    // CardDialog closes the confirm itself on error, so the card dialog is what stays open: one Escape closes it.
    await expect(confirm).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)

    const strip = page.getByRole('button', { name: 'Open RLS panel' })
    await expect(strip).toBeVisible()
    await expect(strip).toContainText('FILTERED · 0 ROWS')
    await strip.click()
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('status', { name: 'Last attempt' })).toContainText('Filtered out by RLS')
    await expect(page.getByRole('status', { name: 'Last attempt' })).toHaveCount(1)
    await expect(page.getByRole('complementary', { name: 'RLS demo panel' })).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(drawer).toHaveCount(0)
    await expect(page.getByRole('complementary', { name: 'RLS demo panel' })).toHaveCount(0)
  })
})

test.describe('phone width', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('compact route, stacked gates, no horizontal scroll', async ({ page }) => {
    await page.goto('/')
    const ys = await page.getByRole('button', { name: /^Log in as / }).evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().y)))
    expect(ys).toHaveLength(4)
    expect(new Set(ys).size).toBe(4)

    await demoLogin(page, 'Victor (viewer)')
    await expect(page.getByRole('link', { name: 'Back to Acme Demo Team' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Account: Victor/ })).toBeVisible()
    const box = await page.getByRole('button', { name: /^Account: Victor/ }).boundingBox()
    expect(box?.height).toBeGreaterThanOrEqual(24)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })
})
