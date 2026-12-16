import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'

export type Profile = { id: string; display_name: string; avatar_url: string | null; demo_key: string | null }

export function profileKey(userId: string | undefined) {
  return ['profile', userId] as const
}

export function useProfile() {
  const { user } = useAuth()
  return useQuery({
    queryKey: profileKey(user?.id),
    enabled: !!user,
    queryFn: async (): Promise<Profile> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, display_name, avatar_url, demo_key')
        .eq('id', user!.id)
        .single()
      if (error) throw error
      return data
    },
  })
}
