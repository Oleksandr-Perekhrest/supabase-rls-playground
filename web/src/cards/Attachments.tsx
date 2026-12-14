import { useState, type ChangeEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ErrorBanner } from '../components/ErrorBanner'
import { validateAttachment } from '../lib/attachments'
import { can } from '../lib/permissions'
import type { Role } from '../lib/types'
import { deleteAttachment, downloadUrl, uploadAttachment, useAttachments } from './attachmentsApi'

type Props = { cardId: string; teamId: string; role: Role | null }

export function Attachments({ cardId, teamId, role }: Props) {
  const qc = useQueryClient()
  const list = useAttachments(teamId, cardId)
  const [validationError, setValidationError] = useState<string | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: ['attachments', cardId] })

  const upload = useMutation({
    mutationFn: (file: File) => uploadAttachment(teamId, cardId, file),
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: (name: string) => deleteAttachment(teamId, cardId, name),
    onSuccess: refresh,
  })
  const open = useMutation({
    mutationFn: async (name: string) => {
      const url = await downloadUrl(teamId, cardId, name)
      window.open(url, '_blank', 'noopener')
    },
  })

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const input = e.target
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    upload.reset()
    const problem = validateAttachment(file)
    setValidationError(problem)
    if (problem === null) upload.mutate(file)
  }

  // list() does not return who uploaded an object, so uploader-only deletes can't be shown in the UI;
  // Delete is offered to owners only. RLS still lets uploaders delete their own objects directly.
  const canDelete = can(role, 'attachment.delete', { isUploader: false })

  return (
    <section role="region" aria-label="Attachments" className="space-y-2">
      <h3 className="text-sm font-semibold">
        Attachments
      </h3>
      {list.data?.length === 0 && <p className="text-sm text-gray-500">No attachments yet.</p>}
      <ul className="space-y-1">
        {list.data?.map((a) => (
          <li key={a.name} className="flex items-center gap-2 text-sm">
            <a
              href="#"
              className="text-blue-700 underline"
              onClick={(e) => {
                e.preventDefault()
                open.mutate(a.name)
              }}
            >
              {a.displayName}
            </a>
            {canDelete && (
              <button
                type="button"
                disabled={remove.isPending}
                className="rounded border px-2 py-0.5 text-xs"
                onClick={() => remove.mutate(a.name)}
              >
                Delete
              </button>
            )}
          </li>
        ))}
      </ul>
      {can(role, 'attachment.upload') && (
        <label className="block text-sm">
          Attach file
          <input
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain"
            disabled={upload.isPending}
            onChange={onPick}
            className="mt-1 block text-sm"
          />
        </label>
      )}
      <ErrorBanner error={validationError ?? list.error ?? upload.error ?? remove.error ?? open.error} />
    </section>
  )
}
