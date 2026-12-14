import { useEffect, useState } from 'react'
import { supabaseAnonKey, supabaseUrl } from '../lib/supabase'

export function useGithubEnabled(): boolean {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    let cancelled = false
    fetch(`${supabaseUrl}/auth/v1/settings`, { headers: { apikey: supabaseAnonKey } })
      .then((res) => res.json() as Promise<{ external?: { github?: boolean } }>)
      .then((settings) => {
        if (!cancelled) setEnabled(settings.external?.github === true)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  return enabled
}
