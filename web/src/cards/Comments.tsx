import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/useAuth'
import { ErrorBanner } from '../components/ErrorBanner'
import { useShowAction } from '../demo/prefs'
import type { Role } from '../lib/types'
import { useMembers } from '../teams/api'
import { addComment, deleteComment, editComment, useComments } from './api'

export function Comments({ cardId, teamId, boardId, role }: { cardId: string; teamId: string; boardId: string; role: Role | null }) {
  const { user } = useAuth()
  const showAction = useShowAction()
  const qc = useQueryClient()
  const comments = useComments(cardId)
  const members = useMembers(teamId)
  const [body, setBody] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')

  const refresh = () => qc.invalidateQueries({ queryKey: ['comments', cardId] })
  const add = useMutation({
    mutationFn: (b: string) => addComment(cardId, b),
    meta: { action: 'comment.create', boardId },
    onSuccess: async () => {
      await refresh()
      setBody('')
    },
  })
  const edit = useMutation({
    mutationFn: (v: { id: string; body: string }) => editComment(v.id, v.body),
    meta: { action: 'comment.edit', boardId },
    onSuccess: async () => {
      await refresh()
      setEditingId(null)
    },
  })
  const remove = useMutation({
    mutationFn: (id: string) => deleteComment(id),
    meta: { action: 'comment.delete', boardId },
    onSuccess: refresh,
  })

  const names = new Map(members.data?.map((m) => [m.user_id, m.profile?.display_name ?? 'Unknown']))

  function onAdd(e: FormEvent) {
    e.preventDefault()
    add.mutate(body.trim())
  }
  function onEdit(e: FormEvent, id: string) {
    e.preventDefault()
    edit.mutate({ id, body: draft.trim() })
  }

  return (
    <section role="region" aria-label="Comments" className="space-y-3">
      <h3 className="text-sm font-semibold">Comments</h3>
      <ErrorBanner error={comments.error ?? add.error ?? edit.error ?? remove.error} />
      <ul className="space-y-2">
        {comments.data?.map((c) => {
          const isAuthor = c.author_id === user?.id
          return (
            <li key={c.id} className="rounded border border-gray-200 p-2 text-sm">
              <div className="text-xs text-gray-500">{names.get(c.author_id) ?? 'Former member'}</div>
              {editingId === c.id ? (
                <form onSubmit={(e) => onEdit(e, c.id)} className="space-y-2">
                  <textarea
                    aria-label="Edit comment"
                    required
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    className="block w-full rounded border border-gray-300 px-2 py-1"
                  />
                  <div className="flex gap-2">
                    <button type="submit" disabled={edit.isPending} className="rounded bg-gray-900 px-2 py-1 text-xs text-white">
                      Save comment
                    </button>
                    <button type="button" className="rounded border px-2 py-1 text-xs" onClick={() => setEditingId(null)}>
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <p className="whitespace-pre-wrap">{c.body}</p>
              )}
              {editingId !== c.id && (
                <div className="mt-1 flex gap-2">
                  {showAction(role, 'comment.edit', { isAuthor }) && (
                    <button
                      type="button"
                      className="text-xs text-blue-700 hover:underline"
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
                      className="text-xs text-red-700 hover:underline"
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
        <form onSubmit={onAdd} className="space-y-2">
          <label className="block text-sm">
            Add a comment
            <textarea
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="mt-1 block w-full rounded border border-gray-300 px-2 py-1"
            />
          </label>
          <button type="submit" disabled={add.isPending} className="rounded bg-gray-900 px-3 py-1 text-sm text-white">
            Comment
          </button>
        </form>
      )}
    </section>
  )
}
