import { describe, expect, it } from 'vitest'
import type { Role } from '../lib/types'
import { capabilityRows } from './capabilities'
import { BOARD_CONTENT_GROUP_IDS, CANNOT_GROUPS, COLLAPSED_PHRASE, MERGED_PHRASES, cannotPhrases } from './cannot'

const ROLES: Role[] = ['owner', 'member', 'viewer']
const opts = { demoTeam: false }

function shownGroups(role: Role) {
  // Merged lines stand for their parts.
  const phrases = cannotPhrases(role, opts).flatMap((p) => MERGED_PHRASES.find((m) => m.merged === p)?.parts ?? [p])
  const collapsed = phrases.includes(COLLAPSED_PHRASE)
  return CANNOT_GROUPS.filter(
    (g) =>
      phrases.includes(g.phrase) ||
      (g.ownPhrase !== undefined && phrases.includes(g.ownPhrase)) ||
      (collapsed && BOARD_CONTENT_GROUP_IDS.includes(g.id)),
  )
}

describe('cannotPhrases', () => {
  it('never claims a role cannot do something it can', () => {
    for (const role of ROLES) {
      const rows = capabilityRows(role)
      for (const g of shownGroups(role)) {
        for (const a of g.actions) {
          expect(rows.find((r) => r.action === a)!.allowed, `${role} ${a}`).not.toBe('yes')
        }
      }
    }
  })

  it('covers every forbidden action', () => {
    for (const role of ROLES) {
      const shown = new Set(shownGroups(role).flatMap((g) => g.actions))
      for (const r of capabilityRows(role)) {
        if (r.allowed !== 'yes') expect(shown.has(r.action), `${role} ${r.action}`).toBe(true)
      }
    }
  })

  it('lists a member limits', () => {
    expect(cannotPhrases('member', opts)).toEqual([
      'manage the team',
      'delete boards or make them public',
      'delete columns',
      "delete others' cards and files",
      "edit or delete others' comments",
    ])
  })

  it('collapses a viewer board limits', () => {
    expect(cannotPhrases('viewer', opts)).toEqual([
      'manage the team',
      'change anything on the board',
      'comment',
      'upload files',
    ])
  })

  it('explains the outsider case in one sentence', () => {
    expect(cannotPhrases(null, opts)).toEqual(["You're not in this team: you see only its public boards."])
  })

  it('lists only the comment rule for a regular owner, then the guard locks for the demo owner', () => {
    expect(cannotPhrases('owner', opts)).toEqual(["edit others' comments"])
    expect(cannotPhrases('owner', { demoTeam: true }).slice(-5)).toEqual([
      'delete the team',
      'change team membership',
      'manage invites',
      'delete boards',
      'change board visibility',
    ])
  })
})
