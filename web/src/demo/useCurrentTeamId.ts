import { useCurrentRoute } from '../shell/useCurrentRoute'

export function useCurrentTeamId(): string | null {
  return useCurrentRoute().teamId
}
