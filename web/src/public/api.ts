import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { expectRpc } from '../lib/rls'
import { supabase } from '../lib/supabase'

export function useDemoPublicBoardId(): UseQueryResult<string | null> {
  return useQuery({
    queryKey: ['demo-public-board-id'],
    queryFn: async () => expectRpc(await supabase.rpc('demo_public_board_id')),
  })
}
