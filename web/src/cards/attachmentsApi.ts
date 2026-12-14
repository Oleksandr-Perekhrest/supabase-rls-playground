import { useQuery } from '@tanstack/react-query'
import { attachmentDisplayName, attachmentPath } from '../lib/attachments'
import { fromStorageError, RlsError } from '../lib/rls'
import { supabase } from '../lib/supabase'

const BUCKET = 'card-attachments'

export type AttachmentItem = {
  name: string
  displayName: string
  size: number
  signedUrl: string
}

// Signed URLs live 10 minutes; the query goes stale after 5 so a rendered link is never close to expiry.
const URL_TTL_SECONDS = 600
const URL_STALE_MS = 5 * 60_000

// Storage list() returns no owner field (verified against Storage in the local stack: keys are
// name, id, updated_at, created_at, last_accessed_at, metadata, version, archived_at,
// is_delete_marker, is_versioned), so the uploader is unknown to the client.
export function useAttachments(teamId: string, cardId: string) {
  return useQuery({
    queryKey: ['attachments', cardId],
    staleTime: URL_STALE_MS,
    queryFn: async (): Promise<AttachmentItem[]> => {
      const { data, error } = await supabase.storage.from(BUCKET).list(`${teamId}/${cardId}`)
      if (error) throw fromStorageError(error)
      if (data.length === 0) return []
      const prefix = `${teamId}/${cardId}`
      const signed = await supabase.storage
        .from(BUCKET)
        .createSignedUrls(data.map((o) => `${prefix}/${o.name}`), URL_TTL_SECONDS)
      if (signed.error) throw fromStorageError(signed.error)
      const urls = new Map(signed.data.map((s) => [s.path, s]))
      return data.map((o) => {
        const entry = urls.get(`${prefix}/${o.name}`)
        if (!entry?.signedUrl) throw new Error(entry?.error ?? `No signed URL for ${o.name}`)
        return {
          name: o.name,
          displayName: attachmentDisplayName(o.name),
          size: (o.metadata as { size?: number } | null)?.size ?? 0,
          signedUrl: entry.signedUrl,
        }
      })
    },
  })
}

export async function uploadAttachment(teamId: string, cardId: string, file: File) {
  // No update policy exists on storage.objects, so never upsert; names are unique via the timestamp prefix.
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(attachmentPath(teamId, cardId, file.name, Date.now()), file, { upsert: false })
  if (error) throw fromStorageError(error)
}

export async function deleteAttachment(teamId: string, cardId: string, name: string) {
  const { data, error } = await supabase.storage.from(BUCKET).remove([`${teamId}/${cardId}/${name}`])
  if (error) throw fromStorageError(error)
  // An empty result means RLS filtered the delete.
  if (data.length === 0) throw new RlsError('filtered', null, 'No objects deleted')
}
