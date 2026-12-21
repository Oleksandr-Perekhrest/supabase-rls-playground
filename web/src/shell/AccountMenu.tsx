import { useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ErrorBanner } from '../components/ErrorBanner'
import { expectRows } from '../lib/rls'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/useAuth'
import { profileKey, useProfile } from '../auth/useProfile'
import { usePanelPinned } from '../demo/prefs'
import { isDemoUser, startDemoSession } from '../demo/session'
import { DEMO_USERS, type DemoUserKey } from '../demo/users'
import { useMyRoleState } from '../teams/api'
import { ChevronDownIcon } from '../ui/icons'
import { useCurrentRoute } from './useCurrentRoute'
import { Menu, MenuItem, MenuSeparator } from '../ui/Menu'
import { Modal } from '../ui/Modal'
import { buttonClass, fieldClass, labelClass } from '../ui/styles'

export function AccountMenu() {
  const { user } = useAuth()
  const profile = useProfile()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [pinned, setPinned] = usePanelPinned()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [switchError, setSwitchError] = useState<unknown>(null)
  const { teamId } = useCurrentRoute()
  const { role: myRole, isPending } = useMyRoleState(teamId)

  const rename = useMutation({
    mutationFn: async (displayName: string) =>
      expectRows(
        await supabase
          .from('profiles')
          .update({ display_name: displayName })
          .eq('id', user!.id)
          .select('id, display_name, avatar_url'),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: profileKey(user?.id) })
      setEditing(false)
    },
  })

  function onSave(e: FormEvent) {
    e.preventDefault()
    rename.mutate(name.trim())
  }

  async function switchTo(key: DemoUserKey) {
    setSwitchError(null)
    try {
      await startDemoSession(key)
    } catch (e) {
      setSwitchError(e)
    }
  }

  const displayName = profile.data?.display_name
  // While the members load, hold the space with a neutral dash instead of a claim.
  const role = teamId ? (isPending ? '…' : (myRole ?? 'not a member')) : null
  const knownRole = role && !isPending ? role : null
  const accountLabel = `Account${displayName ? `: ${displayName}` : ''}${displayName && knownRole ? `, ${knownRole}` : ''}`
  const demo = isDemoUser(user)

  return (
    <>
      <div className="relative">
      <Menu
        label={accountLabel}
        triggerRef={triggerRef}
        trigger={
          <span className="flex min-w-0 items-stretch font-sign text-sm font-semibold uppercase tracking-wider text-signbar-ink">
            {/* Generated content: the initial is decoration, not visible text that must appear in the button's name. */}
            <span
              aria-hidden="true"
              data-initial={displayName ? displayName.charAt(0) : 'A'}
              className="flex size-8 items-center justify-center bg-signbar-accent text-signbar-on-accent before:content-[attr(data-initial)]"
            />
            <span className="flex min-w-0 items-center gap-1 border border-signbar-line px-2">
              {displayName && (
                <span className="hidden max-w-[10rem] truncate sm:inline" title={displayName}>
                  {displayName}
                </span>
              )}
              {displayName && role && (
                <span className="hidden shrink-0 whitespace-pre text-signbar-muted sm:inline">· {role}</span>
              )}
              <ChevronDownIcon size={14} />
            </span>
          </span>
        }
      >
        {demo && (
          <>
            {DEMO_USERS.filter((u) => u.key !== profile.data?.demo_key).map((u) => (
              <MenuItem key={u.key} onSelect={() => void switchTo(u.key)}>
                Switch to {u.name} ({u.label})
              </MenuItem>
            ))}
            <MenuSeparator />
          </>
        )}
        <MenuItem
          onSelect={() => {
            setName(profile.data?.display_name ?? '')
            rename.reset()
            setEditing(true)
          }}
        >
          Edit display name
        </MenuItem>
        {!demo && (
          <MenuItem onSelect={() => setPinned(!pinned)}>{pinned ? 'Hide RLS panel' : 'Show RLS panel'}</MenuItem>
        )}
        <MenuSeparator />
        <MenuItem onSelect={() => void supabase.auth.signOut({ scope: 'local' })}>Log out</MenuItem>
      </Menu>
      {switchError !== null && (
        <div className="absolute right-0 top-full z-40 mt-1 w-64">
          <ErrorBanner error={switchError} />
        </div>
      )}
      </div>
      <Modal label="Edit display name" open={editing} onClose={() => setEditing(false)} returnFocusRef={triggerRef}>
        <form onSubmit={onSave} className="space-y-3 p-4">
          <label className={labelClass}>
            Display name
            <input
              required
              data-autofocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`${fieldClass} mt-1`}
            />
          </label>
          <ErrorBanner error={rename.error} />
          <div className="flex gap-2">
            <button type="submit" disabled={rename.isPending} className={buttonClass('primary')}>
              Save
            </button>
            <button type="button" onClick={() => setEditing(false)} className={buttonClass('secondary')}>
              Cancel
            </button>
          </div>
        </form>
      </Modal>
    </>
  )
}
