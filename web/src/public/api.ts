import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { expectRpc } from '../lib/rls'
import { supabase } from '../lib/supabase'

export function useDemoPublicBoardId(): UseQueryResult<string | null> {
  return useQuery({
    queryKey: ['demo-public-board-id'],
    queryFn: async () => expectRpc(await supabase.rpc('demo_public_board_id')),
  })
}

export function usePublicProfiles(ids: string[]): UseQueryResult<Map<string, string>> {
  const sorted = [...new Set(ids)].sort()
  return useQuery({
    queryKey: ['public-profiles', sorted],
    enabled: sorted.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, display_name, avatar_url')
        .in('id', sorted)
      if (error) throw error
      return new Map(data.map((p) => [p.id, p.display_name]))
    },
  })
}
