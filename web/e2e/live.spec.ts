import { expect, test, type Page } from '@playwright/test'
import { adminClient, loadEnv } from './admin'
import { demoLogin } from './demo'
import { addCard as addCardTo } from './cards'
import { inviteAndJoin, signUp } from './helpers'

// Owner (a) and member (b) on one board, each in their own browser context.
const addCard = (page: Page, title: string) => addCardTo(page, 'To do', title)

async function twoWindows(page: Page, browser: import('@playwright/test').Browser, opts: { memberOpensBoard?: boolean } = {}) {
  await signUp(page, 'Live Owner')
  await page.getByRole('button', { name: 'Create team' }).click()
  await page.getByLabel('Team name').fill('Signal Team')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Signal Team' }).click()
  await expect(page).toHaveURL(/\/teams\/[0-9a-f-]{36}$/)
  const teamId = page.url().split('/').pop()!
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Board name').fill('Signal Board')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Signal Board' }).click()
  await expect(page.getByRole('region', { name: 'Done' })).toBeVisible()

  const context = await browser.newContext()
  const member = await context.newPage()
  await signUp(member, 'Live Member')
  await inviteAndJoin(page, teamId, 'member', member)
  await member.getByRole('link', { name: 'Signal Board' }).click()
  await expect(member.getByRole('region', { name: 'To do' })).toBeVisible()
  const boardUrl = member.url()
  if (opts.memberOpensBoard === false) {
    await member.goBack()
    await expect(member.getByRole('link', { name: 'Signal Board' })).toBeVisible()
  }
  await page.goto(boardUrl)
  await expect(page.getByRole('region', { name: 'To do' })).toBeVisible()
  return { member, context, boardUrl }
}

test('the open create dialog shows a skeleton in the other window until it creates or closes', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  const todo = page.getByRole('region', { name: 'To do' })
  const form = page.getByRole('dialog', { name: 'New card' })
  const skeleton = member.getByRole('region', { name: 'To do' }).getByTestId('live-skeleton')
  await todo.getByRole('button', { name: 'Add card' }).click()
  await expect(skeleton).toHaveText('Live Owner is adding a card')
  await form.getByRole('button', { name: 'Close' }).click()
  await expect(skeleton).toHaveCount(0)

  await todo.getByRole('button', { name: 'Add card' }).click()
  await expect(skeleton).toHaveText('Live Owner is adding a card')
  await form.getByLabel('Title').fill('Skeleton card')
  await form.getByRole('button', { name: 'Create card' }).click()
  await expect(skeleton).toHaveCount(0)
  await expect(member.getByRole('button', { name: 'Skeleton card', exact: true })).toBeVisible()
  await context.close()
})

test('dragging a card shows "moving this" on the other side', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  await addCard(page, 'Skeleton card')
  const card = page.getByRole('region', { name: 'To do' }).getByRole('button', { name: 'Skeleton card', exact: true })
  const from = (await card.boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10, { steps: 3 })

  const tag = member.getByTestId('live-tag')
  await expect(tag).toHaveText('Live Owner is moving this')
  // The tag is a sibling of the card button, so the button keeps its name.
  await expect(member.getByRole('button', { name: 'Skeleton card', exact: true })).toBeVisible()

  const to = (await page.getByRole('region', { name: 'Done' }).boundingBox())!
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 })
  await page.mouse.up()
  await expect(tag).toHaveCount(0)
  await expect(member.getByRole('region', { name: 'Done' }).getByRole('button', { name: 'Skeleton card', exact: true })).toBeVisible()
  await context.close()
})

test('a closed window does not leave a stuck skeleton', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  await page.getByRole('region', { name: 'To do' }).getByRole('button', { name: 'Add card' }).click()
  const skeleton = member.getByTestId('live-skeleton')
  await expect(skeleton).toHaveText('Live Owner is adding a card')
  await page.close()
  await expect(skeleton).toHaveCount(0, { timeout: 10_000 })
  await context.close()
})

test('a card created elsewhere flips in on the other window but not on the creator', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  const flipped = member.waitForFunction(() => document.querySelector('.motion-created'), null, { polling: 'raf' })
  await addCard(page, 'Flip card')
  await flipped
  await expect(member.locator('.motion-created')).toHaveCount(0) // gone within a moment
  await expect(page.locator('.motion-created')).toHaveCount(0)
  await context.close()
})

// A running slide: a transform animation on a list item (the card) or a column wrapper.
const sliding = () =>
  document.getAnimations().some((a) => {
    const effect = a.effect as KeyframeEffect | null
    return effect?.target?.tagName === 'LI' && a.playState === 'running' && 'transform' in (effect.getKeyframes()[0] ?? {})
  })

test('a card moved elsewhere slides in the other window but not in the mover', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  await addCard(page, 'Slide card')
  await expect(member.getByRole('button', { name: 'Slide card', exact: true })).toBeVisible()
  const sourceX = (await member.getByRole('region', { name: 'To do' }).boundingBox())!.x
  const targetX = (await member.getByRole('region', { name: 'Done' }).boundingBox())!.x
  // The slide runs on a floating copy: sample where it first shows. A copy clipped by the
  // target column would start at the target column's edge instead of the source column.
  const slid = member.waitForFunction(
    () => {
      const copy = document.querySelector('body > li[inert]')
      if (!copy) return null
      return { left: copy.getBoundingClientRect().left, testIds: copy.querySelectorAll('[data-testid]').length + (copy.hasAttribute('data-testid') ? 1 : 0), hidden: copy.getAttribute('aria-hidden') }
    },
    null,
    { polling: 'raf' },
  )
  const dialog = await openCard(page, 'Slide card')
  await dialog.getByLabel('Column').selectOption({ label: 'Done' })
  await expect(member.getByRole('region', { name: 'Done' }).getByRole('button', { name: 'Slide card', exact: true })).toBeVisible()
  const first = (await (await slid).jsonValue()) as { left: number; testIds: number; hidden: string }
  expect(first.hidden).toBe('true')
  expect(first.testIds).toBe(0)
  expect(Math.abs(first.left - sourceX)).toBeLessThan(Math.abs(first.left - targetX))
  await expect(member.locator('body > li[inert]')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('region', { name: 'Done' }).getByRole('button', { name: 'Slide card', exact: true })).toBeVisible()
  expect(await page.evaluate(sliding)).toBe(false)
  await context.close()
})

test('revisiting a board does not animate it as new', async ({ page }) => {
  await signUp(page, 'Revisit Owner')
  await page.getByRole('button', { name: 'Create team' }).click()
  await page.getByLabel('Team name').fill('Revisit Team')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Revisit Team' }).click()
  const urls: Record<string, string> = {}
  for (const name of ['Board One', 'Board Two']) {
    await page.getByRole('button', { name: 'New board' }).click()
    await page.getByLabel('Board name').fill(name)
    await page.getByRole('button', { name: 'Create', exact: true }).click()
    await page.getByRole('link', { name: name }).click()
    await expect(page.getByRole('region', { name: 'Done' })).toBeVisible()
    await addCard(page, `${name} card`)
    urls[name] = page.url()
    // The create dialog replaces the history entry (Back must not close a draft): one step to the team page.
    await page.goBack()
  }
  // Both boards are cached now. The route has no board-to-board link, so move between them
  // in place (the router listens for popstate) instead of through the team page.
  const goTo = (url: string) =>
    page.evaluate((u) => {
      history.pushState(null, '', u)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }, new URL(url).pathname)
  await page.getByRole('link', { name: 'Board One' }).click()
  await expect(page.getByRole('button', { name: 'Board One card', exact: true })).toBeVisible()
  await page.evaluate(() => {
    const w = window as unknown as { __animated: boolean }
    w.__animated = false
    new MutationObserver(() => {
      if (document.querySelector('.motion-created, .motion-column-deleted, .motion-deleted')) w.__animated = true
    }).observe(document.body, { subtree: true, childList: true, attributes: true })
  })
  await goTo(urls['Board Two']!)
  await expect(page.getByRole('button', { name: 'Board Two card', exact: true })).toBeVisible()
  await goTo(urls['Board One']!)
  await expect(page.getByRole('button', { name: 'Board One card', exact: true })).toBeVisible()
  await page.waitForTimeout(600)
  expect(await page.evaluate(() => (window as unknown as { __animated: boolean }).__animated)).toBe(false)
})

test('under reduced motion a card created elsewhere lands without running animations', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  await member.emulateMedia({ reducedMotion: 'reduce' })
  await addCard(page, 'Instant card')
  await expect(member.getByRole('button', { name: 'Instant card', exact: true })).toBeVisible()
  expect(await member.evaluate(() => document.getAnimations().length)).toBe(0)
  await expect(member.locator('.motion-created')).toHaveCount(0)
  await context.close()
})

test('a card button keeps its accessible name while tagged', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  await addCard(page, 'Skeleton card')
  const card = page.getByRole('region', { name: 'To do' }).getByRole('button', { name: 'Skeleton card', exact: true })
  const from = (await card.boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10, { steps: 3 })
  await expect(member.getByTestId('live-tag')).toHaveText('Live Owner is moving this')
  await expect(member.getByRole('button', { name: 'Skeleton card', exact: true })).toBeVisible()
  await expect(member.getByTestId('card')).toHaveText('Skeleton card')
  await page.mouse.up()
  await context.close()
})

async function openCard(page: Page, title: string) {
  await page.getByRole('button', { name: title, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: title })
  await expect(dialog).toBeVisible()
  return dialog
}

test('typing a comment shows on the card and in the open dialog elsewhere', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  await addCard(page, 'Chat card')
  await expect(member.getByRole('button', { name: 'Chat card', exact: true })).toBeVisible()
  const dialogA = await openCard(page, 'Chat card')
  const dialogB = await openCard(member, 'Chat card')
  await dialogA.getByLabel('Add a comment').pressSequentially('hel')
  const typedAt = Date.now()
  await expect(dialogB.getByTestId('live-typing')).toHaveText('Live Owner is typing…')
  await dialogB.getByRole('button', { name: 'Close' }).click()
  const tag = member.getByTestId('live-tag')
  await expect(tag).toHaveText('Live Owner is typing a comment')
  // Idle end (5 s), not expiry (8 s after the last keystroke).
  await expect(tag).toHaveCount(0, { timeout: 7_500 })
  expect(Date.now() - typedAt).toBeLessThan(8_000)
  await context.close()
})

test('editing the title shows "editing" on the card', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  await addCard(page, 'Edit card')
  await expect(member.getByRole('button', { name: 'Edit card', exact: true })).toBeVisible()
  const dialog = await openCard(page, 'Edit card')
  await dialog.getByLabel('Title').pressSequentially('!')
  await expect(member.getByTestId('live-tag')).toHaveText('Live Owner is editing')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('dialog', { name: 'Discard changes?' }).getByRole('button', { name: 'Discard' }).click()
  await expect(member.getByTestId('live-tag')).toHaveCount(0, { timeout: 5_000 })
  await context.close()
})

test('a window closed mid-typing clears the tag', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  await addCard(page, 'Close card')
  await expect(member.getByRole('button', { name: 'Close card', exact: true })).toBeVisible()
  const dialog = await openCard(page, 'Close card')
  await dialog.getByLabel('Add a comment').pressSequentially('abc')
  const tag = member.getByTestId('live-tag')
  await expect(tag).toHaveText('Live Owner is typing a comment')
  await page.close({ runBeforeUnload: true })
  await expect(tag).toHaveCount(0, { timeout: 10_000 })
  await context.close()
})

test('both people appear on the board', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  const list = member.getByRole('list', { name: 'On this board' })
  await expect(list.getByRole('listitem', { name: 'You', exact: true })).toBeVisible()
  await expect(list.getByRole('listitem', { name: 'Live Owner', exact: true })).toBeVisible()
  // The list lives in the side panel, not on the board or in its header.
  await expect(member.getByRole('main').getByRole('list', { name: 'On this board' })).toHaveCount(0)
  await expect(member.getByRole('banner').getByRole('list', { name: 'On this board' })).toHaveCount(0)
  await context.close()
})

test('a live action shows as a LIVE departure', async ({ page, browser }) => {
  const { member, context } = await twoWindows(page, browser)
  await page.getByRole('region', { name: 'To do' }).getByRole('button', { name: 'Add card' }).click()
  const feed = member.getByRole('complementary', { name: 'Activity' })
  await expect(feed).toContainText('Live Owner is adding a card')
  await expect(feed).toContainText('LIVE')
  await context.close()
})

test('the demo board shows the ghosts', async ({ page }) => {
  await demoLogin(page, 'Bob (member)')
  const list = page.getByRole('list', { name: 'On this board' })
  const dan = list.getByRole('listitem', { name: 'Dan (ghost)' })
  await expect(dan).toBeVisible()
  // One line of icons: the name shows in a tooltip on hover.
  await expect(page.getByRole('heading', { name: 'On board:' })).toBeVisible()
  await expect(dan.getByTestId('presence-tooltip')).toBeHidden()
  await dan.hover()
  await expect(dan.getByTestId('presence-tooltip')).toHaveText('Dan (ghost)')
  await expect(list.getByRole('listitem', { name: 'Olena (ghost)' })).toBeVisible()
  await expect(page.getByRole('banner').getByRole('list', { name: 'On this board' })).toHaveCount(0)
  await expect(page.getByRole('main').getByRole('list', { name: 'On this board' })).toHaveCount(0)
})

test('an Olena ghost attempt is announced, denied by RLS, logged and cleared', async ({ page }) => {
  await demoLogin(page, 'Bob (member)')
  const env = loadEnv()
  const boardId = page.url().split('/').pop()!
  // The tick announces, waits delay_ms, then acts. Do not await it before watching the board.
  const tick = fetch(`${env.VITE_SUPABASE_URL}/functions/v1/ghost-tick`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: env.VITE_SUPABASE_ANON_KEY!, 'x-cron-secret': env.CRON_SECRET! },
    body: JSON.stringify({ ghost: 'olena', action: 'attempt_edit', delay_ms: 3000, board_id: boardId }),
  }).then(async (r) => {
    if (!r.ok) throw new Error(`ghost-tick responded ${r.status}`)
    return (await r.json()) as { card_id?: string; outcome?: string }
  })
  tick.catch(() => {}) // an early assertion failure must not leave an unhandled rejection
  try {
    const editing = page.getByTestId('live-tag').filter({ hasText: /^Olena is editing/ })
    await expect(editing.first()).toBeVisible({ timeout: 10_000 })
    // Pin the card this tick targets: the <li> holding the first "editing" tag, found by its title (the first line of the card text; an assignee name may follow).
    const cardTitle = (await page.locator('li').filter({ has: editing.first() }).last().getByTestId('card').innerText()).split('\n')[0]!.trim()
    const li = page.locator('li').filter({ has: page.getByTestId('card').filter({ hasText: cardTitle }) })
    const denied = li.getByTestId('live-tag').filter({ hasText: 'Olena: DENIED' })
    await expect(denied).toBeVisible({ timeout: 10_000 })
    // The single visually hidden announcer says it once.
    await expect(page.getByRole('status').filter({ hasText: "Olena's edit was denied by RLS" })).toHaveCount(1)
    await expect(page.getByRole('complementary', { name: 'Activity' })).toContainText('Olena tried to edit a card — denied by RLS')
    await expect(denied).toHaveCount(0, { timeout: 4_000 })

    const result = await tick
    expect(result.outcome).toBe('denied')
    const { data } = await adminClient().from('cards').select('title').eq('id', result.card_id!).single()
    expect(data!.title).toBe(cardTitle)
  } finally {
    await tick.catch(() => {})
  }
})

test('the side-panel tab counts the others on the board', async ({ page, browser }) => {
  const { member, context, boardUrl } = await twoWindows(page, browser, { memberOpensBoard: false })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'Hide side panel' }).click()
  await expect(page.getByRole('button', { name: 'Show side panel', exact: true })).toBeVisible()
  await member.goto(boardUrl)
  await expect(member.getByRole('region', { name: 'To do' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show side panel, 1 other on this board' })).toBeVisible({ timeout: 10_000 })
  await context.close()
})

test('the tab does not cover the last column menu or the board scrollbar on a phone', async ({ page }) => {
  // Build the board on the phone too: the Add column form must stay reachable in the snapping scroller.
  await page.setViewportSize({ width: 375, height: 800 })
  await signUp(page, 'Phone Owner')
  await page.getByRole('button', { name: 'Create team' }).click()
  await page.getByLabel('Team name').fill('Phone Team')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Phone Team' }).click()
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Board name').fill('Phone Board')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Phone Board' }).click()
  await expect(page.getByRole('region', { name: 'To do' })).toBeVisible()
  for (const name of ['Review', 'Ship']) {
    await page.getByRole('button', { name: 'Add column' }).click()
    await page.getByLabel('Column name').fill(name)
    await page.getByRole('button', { name: 'Add', exact: true }).click({ timeout: 5000 })
    await expect(page.getByRole('region', { name })).toBeVisible()
  }
  const scroller = page.getByTestId('board-scroller')
  const tab = page.getByRole('button', { name: /^Show side panel/ })
  type Box = { x: number; y: number; width: number; height: number }
  const overlaps = (a: Box, b: Box) =>
    a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y

  for (const size of [
    { width: 375, height: 800 },
    { width: 667, height: 375 },
  ]) {
    await page.setViewportSize(size)
    // The board really scrolls sideways, so there is a right end to be covered.
    expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
    await scroller.evaluate((el) => el.scrollTo({ left: el.scrollWidth }))
    await expect.poll(() => scroller.evaluate((el) => Math.round(el.scrollLeft + el.clientWidth - el.scrollWidth))).toBe(0)

    const t = (await tab.boundingBox())!
    const s = (await scroller.boundingBox())!
    // Sanity: the tab sits inside the scroller's box, so the comparisons below mean something.
    expect(t.y).toBeGreaterThanOrEqual(s.y)
    expect(t.y + t.height).toBeLessThanOrEqual(s.y + s.height)
    expect(overlaps(t, { x: s.x, y: s.y + s.height - 24, width: s.width, height: 24 })).toBe(false)

    const lastColumn = page.getByRole('main').getByRole('region').last()
    const menu = lastColumn.getByRole('button', { name: 'Column menu' })
    await expect(menu).toBeVisible()
    expect(overlaps(t, (await menu.boundingBox())!)).toBe(false)
  }
})
