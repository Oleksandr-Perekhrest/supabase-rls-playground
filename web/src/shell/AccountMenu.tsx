import { useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ErrorBanner } from '../components/ErrorBanner'
import { expectRows } from '../lib/rls'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/useAuth'
import { profileKey, useProfile } from '../auth/useProfile'
import { usePanelPinned } from '../demo/prefs'
import { isDemoUser } from '../demo/session'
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

  const accountLabel = `Account${profile.data ? `: ${profile.data.display_name}` : ''}`

  return (
    <>
      <Menu
        triggerRef={triggerRef}
        trigger={
          <span className="font-sign text-sm font-semibold uppercase tracking-wider text-signbar-ink">
            {/* Below lg the name is visually dropped but stays in the accessible name. */}
            <span className="sr-only">{accountLabel}</span>
            <span aria-hidden="true">
              Account<span className="hidden lg:inline">{profile.data ? `: ${profile.data.display_name}` : ''}</span>
            </span>
          </span>
        }
      >
        <MenuItem
          onSelect={() => {
            setName(profile.data?.display_name ?? '')
            rename.reset()
            setEditing(true)
          }}
        >
          Edit display name
        </MenuItem>
        {!isDemoUser(user) && (
          <MenuItem onSelect={() => setPinned(!pinned)}>{pinned ? 'Hide RLS panel' : 'Show RLS panel'}</MenuItem>
        )}
        <MenuSeparator />
        <MenuItem onSelect={() => void supabase.auth.signOut({ scope: 'local' })}>Log out</MenuItem>
      </Menu>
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
