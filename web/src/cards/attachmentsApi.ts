import { useQuery } from '@tanstack/react-query'
import { attachmentDisplayName, attachmentPath } from '../lib/attachments'
import { RlsError } from '../lib/rls'
import { supabase } from '../lib/supabase'

const BUCKET = 'card-attachments'

export type AttachmentItem = {
  name: string
  displayName: string
  size: number
}

// Storage list() returns no owner field (verified against Storage in the local stack: keys are
// name, id, updated_at, created_at, last_accessed_at, metadata, version, archived_at,
// is_delete_marker, is_versioned), so the uploader is unknown to the client.
export function useAttachments(teamId: string, cardId: string) {
  return useQuery({
    queryKey: ['attachments', cardId],
    queryFn: async (): Promise<AttachmentItem[]> => {
      const { data, error } = await supabase.storage.from(BUCKET).list(`${teamId}/${cardId}`)
      if (error) throw error
      return data.map((o) => ({
        name: o.name,
        displayName: attachmentDisplayName(o.name),
        size: (o.metadata as { size?: number } | null)?.size ?? 0,
      }))
    },
  })
}

export async function uploadAttachment(teamId: string, cardId: string, file: File) {
  // No update policy exists on storage.objects, so never upsert; names are unique via the timestamp prefix.
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(attachmentPath(teamId, cardId, file.name, Date.now()), file, { upsert: false })
  if (error) throw error
}

export async function downloadUrl(teamId: string, cardId: string, name: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(`${teamId}/${cardId}/${name}`, 60)
  if (error) throw error
  return data.signedUrl
}

export async function deleteAttachment(teamId: string, cardId: string, name: string) {
  const { data, error } = await supabase.storage.from(BUCKET).remove([`${teamId}/${cardId}/${name}`])
  if (error) throw error
  // An empty result means RLS filtered the delete.
  if (data.length === 0) throw new RlsError('filtered', null, 'No objects deleted')
}
