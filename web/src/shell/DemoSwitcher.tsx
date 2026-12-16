import { useState } from 'react'
import { ErrorBanner } from '../components/ErrorBanner'
import { startDemoSession } from '../demo/session'
import { DEMO_USERS, type DemoUserKey } from '../demo/users'
import { Menu, MenuItem } from '../ui/Menu'

export function DemoSwitcher() {
  const [error, setError] = useState<unknown>(null)

  async function switchTo(key: DemoUserKey) {
    setError(null)
    try {
      await startDemoSession(key)
    } catch (e) {
      setError(e)
    }
  }

  return (
    <div className="relative">
      <Menu
        label="Switch demo user"
        trigger={<span className="font-sign text-sm font-semibold uppercase tracking-wider text-signbar-ink">Switch user ▾</span>}
      >
        {DEMO_USERS.map((u) => (
          <MenuItem key={u.key} onSelect={() => void switchTo(u.key)}>
            {u.name} ({u.label})
          </MenuItem>
        ))}
      </Menu>
      {error !== null && (
        <div className="absolute right-0 top-full z-40 mt-1 w-64">
          <ErrorBanner error={error} />
        </div>
      )}
    </div>
  )
}
