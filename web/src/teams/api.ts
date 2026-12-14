import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/useAuth'
import { expectRows, expectRpc } from '../lib/rls'
import { supabase } from '../lib/supabase'
import type { Role } from '../lib/types'

export type TeamWithRole = { id: string; name: string; is_demo: boolean; role: Role }
export type Member = {
  user_id: string
  role: Role
  profile: { id: string; display_name: string; avatar_url: string | null } | null
}
export type Invite = { id: string; token: string; role: Role; expires_at: string }

export function inviteLink(token: string): string {
  return `${window.location.origin}/invite/${token}`
}

export function useTeams() {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['teams'],
    enabled: !!user,
    queryFn: async (): Promise<TeamWithRole[]> => {
      const { data, error } = await supabase
        .from('team_members')
        .select('role, team:teams(id, name, is_demo)')
        .eq('user_id', user!.id)
      if (error) throw error
      return data
        .flatMap((row) => (row.team ? [{ ...row.team, role: row.role }] : []))
        .sort((a, b) => a.name.localeCompare(b.name))
    },
  })
}

export function useTeam(teamId: string) {
  return useQuery({
    queryKey: ['team', teamId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('teams')
        .select('id, name, is_demo')
        .eq('id', teamId)
        .maybeSingle()
      if (error) throw error
      return data
    },
  })
}

export function useMembers(teamId: string | null) {
  return useQuery({
    queryKey: ['members', teamId],
    enabled: teamId !== null,
    // Deliberately long-lived: the role is display-only, and RLS has the final say.
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<Member[]> => {
      const { data, error } = await supabase
        .from('team_members')
        .select('user_id, role, profile:profiles(id, display_name, avatar_url)')
        .eq('team_id', teamId!)
      if (error) throw error
      return data
    },
  })
}

export function useMyRole(teamId: string | null): Role | null {
  const { user } = useAuth()
  const { data } = useMembers(teamId)
  return data?.find((m) => m.user_id === user?.id)?.role ?? null
}

export function useInvites(teamId: string) {
  return useQuery({
    queryKey: ['invites', teamId],
    queryFn: async (): Promise<Invite[]> => {
      const { data, error } = await supabase
        .from('team_invites')
        .select('id, token, role, expires_at')
        .eq('team_id', teamId)
        .is('used_at', null)
        .gt('expires_at', new Date().toISOString())
        .order('created_at')
      if (error) throw error
      return data
    },
  })
}

export function useTeamMutations(teamId?: string) {
  const qc = useQueryClient()
  const invalidate = async (...keys: (readonly unknown[])[]) => {
    await Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey })))
  }

  const createTeam = useMutation({
    mutationFn: async (name: string): Promise<string> =>
      expectRpc(await supabase.rpc('create_team', { p_name: name })),
    onSuccess: () => invalidate(['teams']),
  })

  const renameTeam = useMutation({
    meta: { action: 'team.rename' },
    mutationFn: async (name: string) =>
      expectRows(await supabase.from('teams').update({ name }).eq('id', teamId!).select('id')),
    onSuccess: () => invalidate(['teams'], ['team', teamId!]),
  })

  const deleteTeam = useMutation({
    meta: { action: 'team.delete' },
    mutationFn: async () =>
      expectRows(await supabase.from('teams').delete().eq('id', teamId!).select('id')),
    onSuccess: () => invalidate(['teams']),
  })

  const setMemberRole = useMutation({
    meta: { action: 'members.manage' },
    mutationFn: async ({ userId, role }: { userId: string; role: Role }) =>
      expectRows(
        await supabase
          .from('team_members')
          .update({ role })
          .eq('team_id', teamId!)
          .eq('user_id', userId)
          .select('user_id'),
      ),
    onSuccess: () => invalidate(['members', teamId!]),
  })

  const removeMember = useMutation({
    meta: { action: 'members.remove' },
    mutationFn: async (userId: string) =>
      expectRows(
        await supabase
          .from('team_members')
          .delete()
          .eq('team_id', teamId!)
          .eq('user_id', userId)
          .select('user_id'),
      ),
    onSuccess: () => invalidate(['members', teamId!], ['teams']),
  })

  // Leaving removes yourself: same action as removing a member, but allowed for any role ({ isSelf: true }).
  const leaveTeam = useMutation({
    meta: { action: 'members.remove' },
    mutationFn: async (userId: string) =>
      expectRows(
        await supabase
          .from('team_members')
          .delete()
          .eq('team_id', teamId!)
          .eq('user_id', userId)
          .select('user_id'),
      ),
    onSuccess: () => invalidate(['members', teamId!], ['teams']),
  })

  const createInvite = useMutation({
    meta: { action: 'invites.manage' },
    mutationFn: async (role: 'member' | 'viewer') => {
      const rows = expectRows(
        await supabase
          .from('team_invites')
          .insert({ team_id: teamId!, role })
          .select('token, expires_at'),
      )
      return rows[0]!
    },
    onSuccess: () => invalidate(['invites', teamId!]),
  })

  const revokeInvite = useMutation({
    meta: { action: 'invites.revoke' },
    mutationFn: async (inviteId: string) =>
      expectRows(await supabase.from('team_invites').delete().eq('id', inviteId).select('id')),
    onSuccess: () => invalidate(['invites', teamId!]),
  })

  return { createTeam, renameTeam, deleteTeam, setMemberRole, removeMember, leaveTeam, createInvite, revokeInvite }
}
