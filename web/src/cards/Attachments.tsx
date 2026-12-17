import { useState, type ChangeEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ErrorBanner } from '../components/ErrorBanner'
import { validateAttachment } from '../lib/attachments'
import { useShowAction } from '../demo/prefs'
import { uploadingOn } from '../live/signals'
import { useLiveMe, useLiveSignals } from '../live/store'
import { useLiveAction } from '../live/useLiveAction'
import type { Role } from '../lib/types'
import { buttonClass, fieldClass, labelClass, signLabelClass } from '../ui/styles'
import { deleteAttachment, uploadAttachment, useAttachments } from './attachmentsApi'

type Props = { cardId: string; teamId: string; boardId: string; role: Role | null }

export function Attachments({ cardId, teamId, boardId, role }: Props) {
  const qc = useQueryClient()
  const showAction = useShowAction()
  const list = useAttachments(teamId, cardId)
  const [validationError, setValidationError] = useState<string | null>(null)
  const liveUpload = useLiveAction('card.upload')
  const uploading = uploadingOn(useLiveSignals(boardId), cardId, useLiveMe())
  const refresh = () => qc.invalidateQueries({ queryKey: ['attachments', cardId] })

  const upload = useMutation({
    mutationFn: (file: File) => uploadAttachment(teamId, cardId, file),
    meta: { action: 'attachment.upload', boardId },
    onSuccess: refresh,
    onSettled: () => liveUpload.end(),
  })
  const remove = useMutation({
    mutationFn: (name: string) => deleteAttachment(teamId, cardId, name),
    meta: { action: 'attachment.delete', boardId },
    onSuccess: refresh,
  })

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const input = e.target
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    upload.reset()
    const problem = validateAttachment(file)
    setValidationError(problem)
    if (problem === null) {
      liveUpload.start({ cardId })
      upload.mutate(file)
    }
  }

  // Storage list() returns no owner (verified against Storage in the local stack), so Delete is shown
  // to owners only; RLS still lets uploaders delete their own files.
  const canDelete = showAction(role, 'attachment.delete')

  return (
    <section role="region" aria-label="Attachments" className="space-y-2">
      <h3 className={signLabelClass}>Attachments</h3>
      {uploading.length > 0 && (
        <p data-testid="live-typing" className="font-body text-sm text-live-ink">
          {uploading.join(', ')} {uploading.length > 1 ? 'are' : 'is'} uploading a file…
        </p>
      )}
      {list.data?.length === 0 && <p className="font-body text-sm text-muted">No attachments yet.</p>}
      <ul className="space-y-1">
        {list.data?.map((a) => (
          <li key={a.name} className="flex items-center gap-2 border border-line px-2 py-1 font-body text-sm">
            <a
              href={a.signedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-w-0 flex-1 truncate text-accent-ink underline"
            >
              {a.displayName}
            </a>
            {canDelete && (
              <button
                type="button"
                disabled={remove.isPending}
                className={buttonClass('secondary', 'sm')}
                onClick={() => remove.mutate(a.name)}
              >
                Delete
              </button>
            )}
          </li>
        ))}
      </ul>
      {showAction(role, 'attachment.upload') && (
        <label className={labelClass}>
          Attach file
          <input
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain"
            disabled={upload.isPending}
            onChange={onPick}
            className={`${fieldClass} mt-1 text-sm file:mr-3 file:border-0 file:bg-column file:px-2 file:py-1 file:font-semibold file:text-ink`}
          />
        </label>
      )}
      <ErrorBanner error={validationError ?? list.error ?? upload.error ?? remove.error} />
    </section>
  )
}
