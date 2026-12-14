export const DEMO_USERS = [
  { key: 'alice', name: 'Alice', label: 'owner' },
  { key: 'bob', name: 'Bob', label: 'member' },
  { key: 'victor', name: 'Victor', label: 'viewer' },
  { key: 'eve', name: 'Eve', label: 'outsider' },
] as const

export type DemoUserKey = (typeof DEMO_USERS)[number]['key']
