import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { demoLogin } from './demo'
import { addCard } from './cards'
import { inviteAndJoin, signUp } from './helpers'

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

async function settle(page: Page): Promise<void> {
  // Dialogs and menus fade in; axe must not sample colours mid-transition.
  await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          // Infinite animations (skeleton pulse) never finish.
          .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => undefined)),
      ),
    )
  await expect
    .poll(() =>
      page.evaluate(() => {
        const open = document.querySelectorAll('dialog[open], [role="menu"]')
        return Array.from(open).every((el) => {
          const s = getComputedStyle(el)
          return s.opacity === '1' && !el.getAnimations().length
        })
      }),
    )
    .toBe(true)
}

async function audit(page: Page) {
  await settle(page)
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze()
  return results.violations.map((v) => ({
    id: v.id,
    nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
  }))
}

async function createTeamAndBoard(page: Page, boardName: string): Promise<string> {
  await page.getByRole('button', { name: 'Create team' }).click()
  await page.getByLabel('Team name').fill('A11y Team')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'A11y Team' }).click()
  await expect(page).toHaveURL(/\/teams\/[0-9a-f-]{36}$/)
  const teamId = page.url().split('/').pop()!
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Board name').fill(boardName)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: boardName }).click()
  await expect(page.getByRole('heading', { name: boardName })).toBeVisible()
  return teamId
}

async function tabUntil(page: Page, matches: () => Promise<boolean>, max = 80): Promise<void> {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    if (await matches()) return
  }
  throw new Error('target never received focus')
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`${theme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme)
    })

    test('axe: landing and login', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByRole('heading', { name: 'Team Kanban' })).toBeVisible()
      expect(await audit(page)).toEqual([])
      await page.goto('/login')
      await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible()
      expect(await audit(page)).toEqual([])
    })

    test('axe: teams page', async ({ page }) => {
      await signUp(page, 'A11y User')
      await expect(page.getByRole('heading', { name: 'Your teams' })).toBeVisible()
      expect(await audit(page)).toEqual([])
    })

    test('axe: demo board, card dialog', async ({ page }) => {
      await demoLogin(page, 'Bob (member)')
      await expect(page.getByTestId('card').first()).toBeVisible()
      expect(await audit(page)).toEqual([])
      await page.getByTestId('card').first().click()
      await expect(page.getByRole('dialog')).toBeVisible()
      expect(await audit(page)).toEqual([])
    })

    test('axe: discard changes confirm', async ({ page }) => {
      await demoLogin(page, 'Bob (member)')
      await expect(page.getByTestId('card').first()).toBeVisible()
      await page.getByTestId('card').first().click()
      await page.getByRole('dialog').getByLabel('Description').fill('Unsaved words')
      await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
      await expect(page.getByRole('dialog', { name: 'Discard changes?' })).toBeVisible()
      expect(await audit(page)).toEqual([])
    })

    test('axe: new card dialog, and its skeleton in another window', async ({ page, browser }) => {
      await signUp(page, 'Skeleton Owner')
      const teamId = await createTeamAndBoard(page, 'Skeleton board')
      const boardUrl = page.url()
      const context = await browser.newContext()
      await context.addInitScript((t) => localStorage.setItem('theme', t), theme)
      const member = await context.newPage()
      await signUp(member, 'Skeleton Member')
      await inviteAndJoin(page, teamId, 'member', member)
      await member.goto(boardUrl)
      await page.goto(boardUrl)
      await expect(member.getByRole('region', { name: 'To do' })).toBeVisible()
      await expect(page.getByRole('region', { name: 'To do' })).toBeVisible()

      await page.getByRole('region', { name: 'To do' }).getByRole('button', { name: 'Add card' }).click()
      await expect(page.getByRole('dialog', { name: 'New card' })).toBeVisible()
      expect(await audit(page)).toEqual([])
      await expect(member.getByRole('region', { name: 'To do' }).getByTestId('live-skeleton')).toBeVisible()
      // Audit the skeleton at the faintest point of its pulse (animate-pulse: 2s, opacity 0.5 at 50%).
      await member.evaluate(() =>
        document.getAnimations().forEach((a) => {
          a.pause()
          a.currentTime = 1000
        }),
      )
      expect(await audit(member)).toEqual([])
      await context.close()
    })

    test('axe: board menu open (owner)', async ({ page }) => {
      await demoLogin(page, 'Alice (owner)')
      await expect(page.getByTestId('card').first()).toBeVisible()
      await page.getByRole('button', { name: 'Board menu' }).click()
      await expect(page.getByRole('menuitem', { name: 'Rename board' })).toBeVisible()
      expect(await audit(page)).toEqual([])
    })

    test('axe: public demo board, logged out', async ({ page }) => {
      await page.goto('/')
      await page.getByRole('link', { name: 'View a public demo board' }).click()
      await expect(page.getByText('Public board — read-only view.')).toBeVisible()
      await expect(page.getByTestId('card').first()).toBeVisible()
      expect(await audit(page)).toEqual([])
    })

    test('axe: phone strip after a FILTERED attempt', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await demoLogin(page, 'Bob (member)')
      await expect(page.getByTestId('card').first()).toBeVisible()
      const strip = page.getByRole('button', { name: 'Open RLS panel' })
      await expect(strip).toContainText('NO ATTEMPT YET')
      expect(await audit(page)).toEqual([])
      await page.getByRole('button', { name: /^Show side panel/ }).click()
      const drawer = page.getByRole('dialog', { name: 'Side panel' })
      await drawer.getByLabel('Try forbidden actions').check()
      await page.keyboard.press('Escape')
      await page.getByTestId('card').first().click()
      await page.getByRole('dialog').getByRole('button', { name: 'Delete card' }).click()
      await page.getByRole('dialog', { name: 'Delete card' }).getByRole('button', { name: 'Confirm delete' }).click()
      await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
      // CardDialog closes the confirm itself on error: the card dialog is what stays open.
      await expect(page.getByRole('dialog', { name: 'Delete card' })).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(strip).toContainText('FILTERED')
      expect(await audit(page)).toEqual([])
    })

    test('focus is visible', async ({ page }) => {
      await demoLogin(page, 'Bob (member)')
      await expect(page.getByTestId('card').first()).toBeVisible()
      const outline = (l: ReturnType<Page['locator']>) =>
        l.evaluate((el) => {
          const s = getComputedStyle(el)
          return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) }
        })

      const isCard = () => page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'card')
      await tabUntil(page, isCard)
      const card = await outline(page.locator(':focus'))
      expect(card.style).not.toBe('none')
      expect(card.width).toBeGreaterThanOrEqual(2)

      const sw = page.getByRole('button', { name: 'Switch demo user' })
      await sw.focus()
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Tab')
      await expect(sw).toBeFocused()
      const sign = await outline(sw)
      expect(sign.style).not.toBe('none')
      expect(sign.width).toBeGreaterThanOrEqual(2)
    })

    test('menu items show a visible keyboard highlight', async ({ page }) => {
      await demoLogin(page, 'Alice (owner)')
      await expect(page.getByTestId('card').first()).toBeVisible()
      const trigger = page.getByRole('button', { name: 'Board menu' })
      await trigger.focus()
      await page.keyboard.press('Enter')
      const first = page.getByRole('menuitem').first()
      await expect(first).toBeFocused()
      await expect(first).toHaveAttribute('data-highlighted', '')
      await settle(page)
      const style = await first.evaluate((el) => {
        const s = getComputedStyle(el)
        return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) }
      })
      expect(style.style).not.toBe('none')
      expect(style.width).toBeGreaterThanOrEqual(2)
    })

    test('keyboard moves a card', async ({ page }) => {
      await signUp(page, 'Kbd Owner')
      await createTeamAndBoard(page, 'Kbd board')
      await addCard(page, 'To do', 'Kbd card')
      const card = page.getByRole('region', { name: 'To do' }).getByTestId('card')
      await card.focus()
      await page.keyboard.press('Space')
      await expect(card).toHaveAttribute('aria-pressed', 'true')
      await page.keyboard.press('ArrowRight')
      // Drop only once the lifted card's preview has crossed into the next column.
      const todoBox = (await page.getByRole('region', { name: 'To do' }).boundingBox())!
      await expect
        .poll(async () => (await page.getByTestId('drag-overlay').boundingBox())?.x ?? 0)
        .toBeGreaterThan(todoBox.x + todoBox.width)
      await page.keyboard.press('Space')
      await expect(page.getByRole('region', { name: 'In progress' }).getByTestId('card')).toHaveText('Kbd card')
      await expect(page.getByRole('region', { name: 'To do' }).getByTestId('card')).toHaveCount(0)
    })

    test('menus and dialogs work from the keyboard', async ({ page }) => {
      await signUp(page, 'Menu Owner')
      await createTeamAndBoard(page, 'Menu board')
      await addCard(page, 'To do', 'Menu card')

      const trigger = page.getByRole('button', { name: 'Board menu' })
      await trigger.focus()
      await page.keyboard.press('Enter')
      const items = page.getByRole('menuitem')
      await expect(items.first()).toBeFocused()
      await page.keyboard.press('ArrowDown')
      await expect(items.nth(1)).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(items).toHaveCount(0)
      await expect(trigger).toBeFocused()

      const card = page.getByTestId('card')
      await card.focus()
      await page.keyboard.press('Enter')
      const dialog = page.getByRole('dialog', { name: 'Menu card' })
      await expect(dialog).toBeVisible()
      for (let i = 0; i < 30; i++) {
        await page.keyboard.press('Tab')
        expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true)
      }
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(card).toBeFocused()
    })
  })
}
