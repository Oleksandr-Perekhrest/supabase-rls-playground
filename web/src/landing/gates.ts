import type { DemoUserKey } from '../demo/users'

export const GATES: Record<DemoUserKey, { gate: 'A' | 'B' | 'C' | 'D'; summary: string }> = {
  alice: {
    gate: 'A',
    summary: 'Owns Acme Demo Team. RLS allows everything; the demo guard still locks membership and board deletion.',
  },
  bob: {
    gate: 'B',
    summary: "Member. Creates and edits boards, columns and cards, but can't delete others' cards.",
  },
  victor: {
    gate: 'C',
    summary: 'Viewer. Read-only: every write is rejected or filtered by RLS.',
  },
  eve: {
    gate: 'D',
    summary: 'Outsider. Not in Acme: its private boards never reach her, not even through Realtime.',
  },
}
