import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

// Display names of the ghosts who are members of the board's team. Read through an RPC so a
// viewer of a public board can see the roster without reading team membership.
export function useBoardGhosts(boardId: string | null): string[] {
  const query = useQuery({
    queryKey: ['board-ghosts', boardId],
    enabled: boardId !== null,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase.rpc('board_ghosts', { p_board_id: boardId! })
      if (error) throw error
      return data.map((r) => r.display_name)
    },
  })
  return query.data ?? EMPTY
}

const EMPTY: string[] = []
