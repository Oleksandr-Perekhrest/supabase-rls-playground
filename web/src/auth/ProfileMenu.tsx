import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ErrorBanner } from '../components/ErrorBanner'
import { expectRows } from '../lib/rls'
import { supabase } from '../lib/supabase'
import { usePanelPinned } from '../demo/prefs'
import { isDemoUser } from '../demo/session'
import { useAuth } from './useAuth'
import { profileKey, useProfile } from './useProfile'

export function ProfileMenu() {
  const { user } = useAuth()
  const profile = useProfile()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [pinned, setPinned] = usePanelPinned()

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

  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="rounded border border-gray-300 px-3 py-1 text-sm"
      >
        Account{profile.data ? `: ${profile.data.display_name}` : ''}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-10 mt-1 w-48 rounded border border-gray-200 bg-white shadow">
          <button
            type="button"
            role="menuitem"
            className="block w-full px-3 py-2 text-left text-sm hover:bg-gray-100"
            onClick={() => {
              setName(profile.data?.display_name ?? '')
              rename.reset()
              setEditing(true)
              setOpen(false)
            }}
          >
            Edit display name
          </button>
          {!isDemoUser(user) && (
            <button
              type="button"
              role="menuitem"
              className="block w-full px-3 py-2 text-left text-sm hover:bg-gray-100"
              onClick={() => {
                setPinned(!pinned)
                setOpen(false)
              }}
            >
              {pinned ? 'Hide RLS panel' : 'Show RLS panel'}
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="block w-full px-3 py-2 text-left text-sm hover:bg-gray-100"
            onClick={() => void supabase.auth.signOut({ scope: 'local' })}
          >
            Log out
          </button>
        </div>
      )}
      {editing && (
        <form
          onSubmit={onSave}
          className="absolute right-0 z-10 mt-1 w-64 space-y-2 rounded border border-gray-200 bg-white p-3 shadow"
        >
          <label className="block text-sm">
            Display name
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 block w-full rounded border border-gray-300 px-2 py-1"
            />
          </label>
          <ErrorBanner error={rename.error} />
          <div className="flex gap-2">
            <button type="submit" disabled={rename.isPending} className="rounded bg-blue-600 px-3 py-1 text-sm text-white">
              Save
            </button>
            <button type="button" onClick={() => setEditing(false)} className="rounded border px-3 py-1 text-sm">
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
