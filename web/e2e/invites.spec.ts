import { expect, test } from '@playwright/test'
import { createInviteLink, signUp } from './helpers'

test('invite flow: signed-out visitor signs up, joins, and the link is single-use', async ({ browser }) => {
  const ownerCtx = await browser.newContext()
  const joinerCtx = await browser.newContext()
  const thirdCtx = await browser.newContext()
  try {
    const owner = await ownerCtx.newPage()
    await signUp(owner, 'Invite Owner')
    await owner.getByRole('button', { name: 'Create team' }).click()
    await owner.getByLabel('Team name').fill('Invite Team')
    await owner.getByRole('button', { name: 'Create', exact: true }).click()
    await owner.getByRole('link', { name: 'Invite Team' }).click()
    await expect(owner).toHaveURL(/\/teams\/[0-9a-f-]{36}$/)
    const teamId = owner.url().split('/').pop()!
    const link = await createInviteLink(owner, teamId, 'member')

    const joiner = await joinerCtx.newPage()
    await joiner.goto(link)
    await expect(joiner.getByRole('heading', { name: 'Log in' })).toBeVisible()
    await joiner.getByRole('link', { name: 'Sign up' }).click()
    await joiner.getByLabel('Display name').fill('Invite Joiner')
    await joiner.getByLabel('Email').fill(`e2e-joiner-${Date.now()}@test.local`)
    await joiner.getByLabel('Password').fill('e2e-password-1')
    await joiner.getByRole('button', { name: 'Create account' }).click()
    await expect(joiner).toHaveURL(link)
    await joiner.getByRole('button', { name: 'Join team' }).click()
    await expect(joiner).toHaveURL(new RegExp(`/teams/${teamId}$`))

    await owner.goto(`/teams/${teamId}/settings`)
    await expect(owner.getByLabel('Role for Invite Joiner')).toHaveValue('member')

    const third = await thirdCtx.newPage()
    await signUp(third, 'Invite Third')
    await third.goto(link)
    await third.getByRole('button', { name: 'Join team' }).click()
    await expect(third.getByRole('alert')).toContainText('This invite was already used.')
  } finally {
    await Promise.all([ownerCtx.close(), joinerCtx.close(), thirdCtx.close()])
  }
})
