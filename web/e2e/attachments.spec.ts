import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { inviteAndJoin, signUp } from './helpers'

const NOTE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'note.txt')

async function setup(page: Page, owner: string): Promise<string> {
  await signUp(page, owner)
  await page.getByRole('button', { name: 'Create team' }).click()
  await page.getByLabel('Team name').fill('Files Team')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Files Team' }).click()
  await expect(page).toHaveURL(/\/teams\/[0-9a-f-]{36}$/)
  const teamId = page.url().split('/').pop()!
  await page.getByRole('button', { name: 'New board' }).click()
  await page.getByLabel('Board name').fill('Sprint')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: 'Sprint' }).click()
  const region = page.getByRole('region', { name: 'To do' })
  await region.getByRole('button', { name: 'Add card' }).click()
  await region.getByLabel('Card title').fill('Task one')
  await region.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(region.getByRole('button', { name: 'Task one' })).toBeVisible()
  return teamId
}

test('owner attaches, opens and deletes a file', async ({ page }) => {
  await setup(page, 'Attach Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  const section = dialog.getByRole('region', { name: 'Attachments' })
  await section.getByLabel('Attach file').setInputFiles(NOTE)
  const link = section.getByRole('link', { name: 'note.txt' })
  await expect(link).toBeVisible()

  // A real link with a pre-signed URL, so opening works inside the click gesture (Safari blocks async popups).
  await expect(link).toHaveAttribute('href', /token=/)
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', /noopener/)
  const res = await page.request.get((await link.getAttribute('href'))!)
  expect(res.ok()).toBe(true)

  await section.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(section.getByRole('link', { name: 'note.txt' })).toHaveCount(0)
})

test('a disallowed file type is rejected before upload', async ({ page }) => {
  await setup(page, 'Reject Owner')
  await page.getByRole('button', { name: 'Task one' }).click()
  const dialog = page.getByRole('dialog', { name: 'Task one' })
  await dialog
    .getByLabel('Attach file')
    .setInputFiles({ name: 'a.zip', mimeType: 'application/zip', buffer: Buffer.from('x') })
  await expect(dialog.getByRole('alert')).toHaveText('This file type is not allowed.')
})

test('a viewer sees the list but cannot attach', async ({ page, browser }) => {
  const teamId = await setup(page, 'List Owner')
  const boardUrl = page.url()
  await page.getByRole('button', { name: 'Task one' }).click()
  await page
    .getByRole('dialog', { name: 'Task one' })
    .getByLabel('Attach file')
    .setInputFiles(NOTE)
  await expect(page.getByRole('link', { name: 'note.txt' })).toBeVisible()

  const viewerContext = await browser.newContext()
  const viewerPage = await viewerContext.newPage()
  await signUp(viewerPage, 'List Viewer')
  await inviteAndJoin(page, teamId, 'viewer', viewerPage)
  await viewerPage.goto(boardUrl)
  // dnd-kit marks a non-draggable (viewer) card aria-disabled, which Playwright treats as disabled; it still opens.
  await viewerPage.getByRole('button', { name: 'Task one' }).click({ force: true })
  const dialog = viewerPage.getByRole('dialog', { name: 'Task one' })
  await expect(dialog.getByRole('link', { name: 'note.txt' })).toBeVisible()
  await expect(dialog.getByLabel('Attach file')).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0)
  await viewerContext.close()
})
