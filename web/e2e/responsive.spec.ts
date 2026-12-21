import { expect, test } from '@playwright/test'
import { demoLogin } from './demo'
import { signUp } from './helpers'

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

test.describe('side-panel tab placement', () => {
  test.use({ viewport: { width: 360, height: 740 } })

  test('the phone sheet closes with its own tab, not a Close button', async ({ page }) => {
    await demoLogin(page, 'Bob (member)')
    await page.getByRole('button', { name: /^Show side panel/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Side panel' })
    await expect(sheet).toBeVisible()
    await expect(sheet.getByRole('button', { name: 'Close' })).toHaveCount(0)
    const hide = sheet.getByRole('button', { name: 'Hide side panel' })
    await expect(hide).toBeVisible()
    const box = await hide.boundingBox()
    expect(Math.abs(box!.width - 28)).toBeLessThan(0.5)
    expect(Math.abs(box!.height - 72)).toBeLessThan(0.5)
    await hide.click()
    await expect(sheet).toHaveCount(0)
  })
})

for (const railShown of [false, true]) {
  test(`the side-panel tab does not cover the board (rail ${railShown ? 'shown' : 'hidden'})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await signUp(page, 'Tab Owner')
    await page.getByRole('button', { name: 'Create team' }).click()
    await page.getByLabel('Team name').fill('Tab Team')
    await page.getByRole('button', { name: 'Create', exact: true }).click()
    await page.getByRole('link', { name: 'Tab Team' }).click()
    await page.getByRole('button', { name: 'New board' }).click()
    await page.getByLabel('Board name').fill('Tab Board')
    await page.getByRole('button', { name: 'Create', exact: true }).click()
    await page.getByRole('link', { name: 'Tab Board' }).click()
    await expect(page.getByRole('region', { name: 'To do' })).toBeVisible()
    await page.getByRole('button', { name: 'Add column' }).click()
    await page.getByLabel('Column name').fill('Review')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Review' })).toBeVisible()
    if (!railShown) {
      await page.getByRole('button', { name: 'Hide side panel' }).click()
    }
    const tab = page.getByRole('button', { name: railShown ? 'Hide side panel' : /^Show side panel/ })
    await expect(tab).toBeVisible()
    await page.getByTestId('board-scroller').evaluate((el) => {
      el.scrollLeft = el.scrollWidth
    })
    const tabBox = await tab.boundingBox()
    const lastBox = await page.getByRole('main').getByRole('region').last().boundingBox()
    expect(lastBox!.x + lastBox!.width).toBeLessThanOrEqual(tabBox!.x + 0.5)
  })
}
