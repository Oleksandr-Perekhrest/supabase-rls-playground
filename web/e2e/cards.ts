import { expect, type Page } from '@playwright/test'

/** Creates a card through the column's Add card tile and the New card dialog, and waits for the dialog to close. */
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
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(region.getByRole('button', { name: title })).toBeVisible()
}
