import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/useAuth'
import { cardsInColumn } from '../boards/moves'
import { useBoardMutations, useCards, useColumns, type Board, type Card } from '../boards/api'
import { ErrorBanner } from '../components/ErrorBanner'
import { useShowAction } from '../demo/prefs'
import { positionForDrop } from '../lib/position'
import { useMembers, useMyRole } from '../teams/api'
import { deleteCard, updateCard } from './api'
import { Attachments } from './Attachments'
import { Comments } from './Comments'

type Props = { board: Board; cardId: string; onClose: () => void }

export function CardDialog({ board, cardId, onClose }: Props) {
  const cards = useCards(board.id)
  const card = cards.data?.find((c) => c.id === cardId)
  if (!cards.data) return null
  if (!card) {
    return (
      <Shell label="Card not found" onClose={onClose}>
        <p className="text-sm">This card does not exist, or you do not have access.</p>
        <CloseButton onClose={onClose} />
      </Shell>
    )
  }
  return <CardForm board={board} card={card} onClose={onClose} />
}

function Shell({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/40 p-6"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-label={label} className="w-full max-w-xl space-y-4 rounded bg-white p-5 shadow-lg">
        {children}
      </div>
    </div>
  )
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" className="rounded border px-3 py-1.5 text-sm" onClick={onClose}>
      Close
    </button>
  )
}

function CardForm({ board, card, onClose }: { board: Board; card: Card; onClose: () => void }) {
  const { user } = useAuth()
  const qc = useQueryClient()
  const role = useMyRole(board.team_id)
  const showAction = useShowAction()
  const members = useMembers(board.team_id)
  const columns = useColumns(board.id)
  const cards = useCards(board.id)
  const { move } = useBoardMutations(board.id)
  const [title, setTitle] = useState(card.title)
  const [description, setDescription] = useState(card.description)
  const [assigneeId, setAssigneeId] = useState(card.assignee_id ?? '')
  const [confirming, setConfirming] = useState(false)

  const canEdit = showAction(role, 'card.edit')
  const canDelete = showAction(role, 'card.delete', { isCreator: card.created_by === user?.id })

  const save = useMutation({
    mutationFn: () =>
      updateCard(card.id, { title: title.trim(), description, assignee_id: assigneeId || null }),
    meta: { action: 'card.edit', boardId: board.id, details: { title: card.title } },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['cards', board.id] })
      onClose()
    },
  })
  const remove = useMutation({
    mutationFn: () => deleteCard(card.id),
    meta: { action: 'card.delete', boardId: board.id, details: { title: card.title } },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['cards', board.id] })
      onClose()
    },
  })

  function onSave(e: FormEvent) {
    e.preventDefault()
    save.mutate()
  }

  function onColumnChange(columnId: string) {
    if (columnId === card.column_id) return
    const siblings = cardsInColumn(cards.data ?? [], columnId)
      .filter((c) => c.id !== card.id)
      .map((c) => c.position)
    move.mutate({ cardId: card.id, columnId, position: positionForDrop(siblings, siblings.length) })
  }

  const fieldClass = 'mt-1 block w-full rounded border border-gray-300 px-2 py-1 disabled:bg-gray-100'
  const assigneeKnown = assigneeId === '' || members.data?.some((m) => m.user_id === assigneeId)

  return (
    <Shell label={card.title} onClose={onClose}>
      <form onSubmit={onSave} className="space-y-3">
        <label className="block text-sm">
          Title
          <input required disabled={!canEdit} value={title} onChange={(e) => setTitle(e.target.value)} className={fieldClass} />
        </label>
        <label className="block text-sm">
          Description
          <textarea disabled={!canEdit} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className={fieldClass} />
        </label>
        <label className="block text-sm">
          Assignee
          <select disabled={!canEdit} value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className={fieldClass}>
            <option value="">Unassigned</option>
            {!assigneeKnown && <option value={assigneeId}>Former member</option>}
            {members.data?.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.profile?.display_name ?? 'Unknown'}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Column
          <select
            disabled={!canEdit}
            value={card.column_id}
            onChange={(e) => onColumnChange(e.target.value)}
            className={fieldClass}
          >
            {columns.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <ErrorBanner error={save.error ?? remove.error ?? move.error} />
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <button type="submit" disabled={save.isPending} className="rounded bg-gray-900 px-3 py-1.5 text-sm text-white">
              Save
            </button>
          )}
          {canDelete && !confirming && (
            <button
              type="button"
              className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-700"
              onClick={() => {
                remove.reset()
                setConfirming(true)
              }}
            >
              Delete card
            </button>
          )}
          {canDelete && confirming && (
            <>
              <span className="text-sm">Delete this card? This cannot be undone.</span>
              <button
                type="button"
                disabled={remove.isPending}
                className="rounded bg-red-700 px-3 py-1.5 text-sm text-white"
                onClick={() => remove.mutate()}
              >
                Confirm delete
              </button>
              <button type="button" className="rounded border px-3 py-1.5 text-sm" onClick={() => setConfirming(false)}>
                Cancel
              </button>
            </>
          )}
          <CloseButton onClose={onClose} />
        </div>
      </form>
      <Attachments cardId={card.id} teamId={board.team_id} boardId={board.id} role={role} />
      <Comments cardId={card.id} teamId={board.team_id} boardId={board.id} role={role} />
    </Shell>
  )
}
