import { useEffect, useState } from 'react'
import { Navigate } from 'react-router'
import { supabase } from '../lib/supabase'

/** Sends a demo user to their demo board; anyone else (or a failed lookup) goes to /teams. */
export function DemoHome() {
  const [target, setTarget] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    void supabase.rpc('demo_home_board_id').then(({ data, error }) => {
      if (!cancelled) setTarget(!error && data ? `/boards/${data}` : '/teams')
    })
    return () => {
      cancelled = true
    }
  }, [])
  if (target) return <Navigate to={target} replace />
  return (
    <main className="p-6">
      <p role="status">Opening your board…</p>
    </main>
  )
}
