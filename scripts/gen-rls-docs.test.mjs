import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderPolicyTable, replaceBetweenMarkers } from './gen-rls-docs.mjs'

const p = [
  { name: 'cards_update', schema: 'public', table: 'cards', command: 'update', roles: ['authenticated'], using: 'x', check: 'y', comment: 'Members | owners can edit cards.' },
  { name: 'card_attachments_select', schema: 'storage', table: 'objects', command: 'select', roles: ['authenticated'], using: 'z', check: null, comment: null },
]

test('renderPolicyTable renders one row per policy in input order', () => {
  assert.equal(renderPolicyTable(p),
    '| Table | Operation | Rule | Policy |\n|---|---|---|---|\n' +
    '| cards | update | Members \\| owners can edit cards. | `cards_update` |\n' +
    '| storage.objects | select | (no comment) | `card_attachments_select` |\n')
})

test('replaceBetweenMarkers replaces only the content between the markers', () => {
  assert.equal(replaceBetweenMarkers('a\n<!-- rls-policies:start -->\nold\n<!-- rls-policies:end -->\nb', 'new\n'),
    'a\n<!-- rls-policies:start -->\nnew\n<!-- rls-policies:end -->\nb')
})

test('replaceBetweenMarkers throws when a marker is missing', () => {
  assert.throws(() => replaceBetweenMarkers('no markers', 'x'), /README markers not found/)
})
