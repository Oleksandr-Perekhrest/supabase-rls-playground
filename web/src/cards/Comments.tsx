import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/useAuth'
import { ErrorBanner } from '../components/ErrorBanner'
import { useShowAction } from '../demo/prefs'
import { COMMENT_IDLE_MS } from '../live/protocol'
import { typingOn } from '../live/signals'
import { useLiveMe, useLiveSignals } from '../live/store'
import { useLiveAction } from '../live/useLiveAction'
import type { Role } from '../lib/types'
import { useMediaQuery } from '../shell/useMediaQuery'
import { useMembers } from '../teams/api'
import { useNow } from '../lib/useNow'
import { departureTime } from '../boards/departures'
import { UserIcon } from '../ui/icons'
import { buttonClass, fieldClass, labelClass, signLabelClass } from '../ui/styles'
import { addComment, deleteComment, editComment, useComments, type Comment } from './api'

type Props = { cardId: string; cardTitle: string; teamId: string; boardId: string; role: Role | null; onDirtyChange?: (dirty: boolean) => void }

export function Comments({ cardId, cardTitle, teamId, boardId, role, onDirtyChange }: Props) {
  const { user } = useAuth()
  const showAction = useShowAction()
  const qc = useQueryClient()
  const comments = useComments(cardId)
  const members = useMembers(teamId)
  const now = useNow()
  const [body, setBody] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const savedBody = comments.data?.find((c) => c.id === editingId)?.body
  const dirty = body.trim() !== '' || (editingId !== null && savedBody !== undefined && draft !== savedBody)
  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])
  const liveComment = useLiveAction('card.comment', { idleMs: COMMENT_IDLE_MS })
  const typing = typingOn(useLiveSignals(boardId), cardId, useLiveMe())

  // Comments that other people added since the list first loaded slide in; the first load and my own do not.
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const seen = useRef<Set<string> | null>(null)
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set())
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => {
    if (!comments.data) return
    const before = seen.current
    seen.current = new Set(comments.data.map((c) => c.id))
    if (!before || reduceMotion) return
    const added = comments.data.filter((c) => !before.has(c.id) && c.author_id !== user?.id).map((c) => c.id)
    if (added.length === 0) return
    setFresh((s) => new Set([...s, ...added]))
    const timer = setTimeout(() => {
      timers.current.delete(timer)
      setFresh((s) => new Set([...s].filter((id) => !added.includes(id))))
    }, 350)
    timers.current.add(timer)
  }, [comments.data, reduceMotion, user?.id])
  useEffect(() => {
    const pending = timers.current
    return () => {
      for (const t of pending) clearTimeout(t)
      pending.clear()
    }
  }, [])

  const refresh = () => qc.invalidateQueries({ queryKey: ['comments', cardId] })
  // The card tile shows a comment count, so adding or deleting one refreshes the cards too (edits do not change it).
  const refreshWithCount = () => Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['cards', boardId] })])
  const add = useMutation({
    mutationFn: (b: string) => addComment(cardId, b),
    meta: { action: 'comment.create', boardId },
    // Clear the field first, and only if it still holds what was posted: the comment can show up (Realtime)
    // before the refetch ends, and anything typed meanwhile is the next comment.
    onSuccess: async (_rows, posted) => {
      setBody((current) => (current.trim() === posted ? '' : current))
      await refreshWithCount()
    },
  })
  const edit = useMutation({
    mutationFn: (v: { id: string; body: string }) => editComment(v.id, v.body),
    meta: { action: 'comment.edit', boardId },
    // Leave edit mode now, not after the refetch: a saved edit must not keep the dialog dirty meanwhile.
    // The cached body is patched so the old text does not show until the refetch lands.
    onSuccess: async (_rows, v) => {
      qc.setQueryData<Comment[]>(['comments', cardId], (list) =>
        list?.map((c) => (c.id === v.id ? { ...c, body: v.body } : c)),
      )
      // Only if the editor is still on this comment: the user may have moved on to edit another meanwhile.
      setEditingId((current) => (current === v.id ? null : current))
      await refresh()
    },
  })
  const remove = useMutation({
    mutationFn: (id: string) => deleteComment(id),
    meta: { action: 'comment.delete', boardId },
    onSuccess: refreshWithCount,
  })

  const names = new Map(members.data?.map((m) => [m.user_id, m.profile?.display_name ?? 'Unknown']))

  function onAdd(e: FormEvent) {
    e.preventDefault()
    liveComment.end()
    add.mutate(body.trim())
  }
  function onBodyChange(value: string) {
    setBody(value)
    if (value === '') {
      liveComment.end()
      return
    }
    liveComment.start({ cardId, title: cardTitle })
    liveComment.touch()
  }
  function onEdit(e: FormEvent, id: string) {
    e.preventDefault()
    edit.mutate({ id, body: draft.trim() })
  }

  return (
    <section role="region" aria-label="Comments" className="flex min-h-0 flex-1 flex-col gap-3 border-t border-line bg-column p-4">
      <h3 className={signLabelClass}>Comments · {comments.data?.length ?? 0}</h3>
      <ErrorBanner error={comments.error ?? add.error ?? edit.error ?? remove.error} />
      {typing.length > 0 && (
        <p data-testid="live-typing" className="font-body text-sm text-live-ink">
          {typing.join(', ')} {typing.length > 1 ? 'are' : 'is'} typing…
        </p>
      )}
      <ul className="min-h-0 flex-1 space-y-3 overflow-y-auto">
        {comments.data?.map((c) => {
          const isAuthor = c.author_id === user?.id
          return (
            <li key={c.id} className={`space-y-1 font-body text-sm ${fresh.has(c.id) ? 'motion-comment' : ''}`}>
              <div className="flex items-center gap-2 font-sign text-xs font-semibold uppercase tracking-wider text-muted">
                <UserIcon size={14} />
                <span>{names.get(c.author_id) ?? 'Former member'}</span>
                <time dateTime={c.created_at} className="font-normal normal-case tracking-normal">
                  {departureTime(c.created_at, now)}
                </time>
              </div>
              {editingId === c.id ? (
                <form onSubmit={(e) => onEdit(e, c.id)} className="space-y-2">
                  <textarea
                    aria-label="Edit comment"
                    required
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    className={fieldClass}
                  />
                  <div className="flex gap-2">
                    <button type="submit" disabled={edit.isPending} className={buttonClass('primary', 'sm')}>
                      Save comment
                    </button>
                    <button type="button" className={buttonClass('secondary', 'sm')} onClick={() => setEditingId(null)}>
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <p className="whitespace-pre-wrap border border-line bg-surface p-2">{c.body}</p>
              )}
              {editingId !== c.id && (
                <div className="mt-1 flex gap-2">
                  {showAction(role, 'comment.edit', { isAuthor }) && (
                    <button
                      type="button"
                      className={buttonClass('ghost', 'sm')}
                      onClick={() => {
                        edit.reset()
                        setDraft(c.body)
                        setEditingId(c.id)
                      }}
                    >
                      Edit
                    </button>
                  )}
                  {showAction(role, 'comment.delete', { isAuthor }) && (
                    <button
                      type="button"
                      className={`${buttonClass('ghost', 'sm')} text-rejected`}
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(c.id)}
                    >
                      Delete
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {showAction(role, 'comment.create') && (
        <form onSubmit={onAdd} className="shrink-0 space-y-2">
          <label className={labelClass}>
            Add a comment
            <textarea
              required
              value={body}
              onChange={(e) => onBodyChange(e.target.value)}
              className={`${fieldClass} mt-1`}
            />
          </label>
          <button type="submit" disabled={add.isPending} className={buttonClass('primary', 'sm')}>
            Comment
          </button>
        </form>
      )}
    </section>
  )
}
