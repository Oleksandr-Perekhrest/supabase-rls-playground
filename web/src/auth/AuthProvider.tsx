import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { clearAttempts } from '../demo/attempts'
import { isDemoTab, leaveDemoTab } from '../demo/storage'
import { supabase } from '../lib/supabase'
import { AuthContext, type AuthState } from './useAuth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const queryClient = useQueryClient()
  // undefined until the first auth event; afterwards the id of the user whose data the cache holds.
  const lastUserId = useRef<string | null | undefined>(undefined)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'SIGNED_OUT' && isDemoTab()) {
        // Back to the shared localStorage session (if any): the reload recreates the client with default storage.
        leaveDemoTab()
        window.location.assign('/')
        return
      }
      const nextUserId = next?.user.id ?? null
      if (lastUserId.current !== undefined && lastUserId.current !== nextUserId) {
        // Another user (or none): drop everything cached for the previous one and close its realtime channels.
        queryClient.clear()
        clearAttempts()
        void supabase.removeAllChannels()
      }
      lastUserId.current = nextUserId
      setSession(next)
      setLoading(false)
    })
    return () => data.subscription.unsubscribe()
  }, [queryClient])

  const value = useMemo<AuthState>(() => ({ session, user: session?.user ?? null, loading }), [session, loading])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
