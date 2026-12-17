import { expect, type Page } from '@playwright/test'

/** Creates a card through the column's Add card tile and the New card dialog, then closes the card it opens. */
export async function addCard(
  page: Page,
  column: string,
  title: string,
  extra?: { description?: string; assignee?: string },
): Promise<void> {
  const region = page.getByRole('region', { name: column })
  await region.getByRole('button', { name: 'Add card', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'New card' })
  await form.getByLabel('Title').fill(title)
  if (extra?.description) await form.getByLabel('Description').fill(extra.description)
  if (extra?.assignee) await form.getByLabel('Assignee').selectOption({ label: extra.assignee })
  await form.getByRole('button', { name: 'Create card' }).click()
  const dialog = page.getByRole('dialog', { name: title })
  await expect(dialog.getByLabel('Title')).toHaveValue(title)
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(region.getByRole('button', { name: title })).toBeVisible()
}
