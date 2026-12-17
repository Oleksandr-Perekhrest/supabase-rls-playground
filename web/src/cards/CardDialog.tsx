import { useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/useAuth'
import { cardsInColumn } from '../boards/moves'
import { useBoardMutations, useCards, useColumns, type Board, type Card } from '../boards/api'
import { ErrorBanner } from '../components/ErrorBanner'
import { useShowAction } from '../demo/prefs'
import { useLiveAction } from '../live/useLiveAction'
import { markOwn } from '../live/useResultMotion'
import { positionForDrop } from '../lib/position'
import { useMembers, useMyRole } from '../teams/api'
import { deleteCard, updateCard } from './api'
import { Attachments } from './Attachments'
import { Comments } from './Comments'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { Modal } from '../ui/Modal'
import { buttonClass, fieldClass as baseFieldClass, labelClass } from '../ui/styles'

type Props = { board: Board; cardId: string; onClose: () => void }

export function CardDialog({ board, cardId, onClose }: Props) {
  const cards = useCards(board.id)
  const card = cards.data?.find((c) => c.id === cardId)
  if (!cards.data) return null
  if (!card) {
    return (
      <Shell label="Card not found" onClose={onClose}>
        <p className="font-body text-sm">This card does not exist, or you do not have access.</p>
        <CloseButton onClose={onClose} />
      </Shell>
    )
  }
  return <CardForm board={board} card={card} onClose={onClose} />
}

function Shell({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal label={label} open onClose={onClose} className="max-w-xl overflow-y-auto">
      <div className="space-y-5 p-5">{children}</div>
    </Modal>
  )
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" className={buttonClass('secondary')} onClick={onClose}>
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
  const liveEdit = useLiveAction('card.edit')

  const canEdit = showAction(role, 'card.edit')
  const canDelete = showAction(role, 'card.delete', { isCreator: card.created_by === user?.id })

  const save = useMutation({
    mutationFn: () =>
      updateCard(card.id, { title: title.trim(), description, assignee_id: assigneeId || null }),
    meta: { action: 'card.edit', boardId: board.id, details: { title: card.title } },
    onSuccess: async () => {
      markOwn(board.id, card.id)
      await qc.invalidateQueries({ queryKey: ['cards', board.id] })
      onClose()
    },
    onSettled: () => liveEdit.end(),
  })
  const remove = useMutation({
    mutationFn: () => deleteCard(card.id),
    meta: { action: 'card.delete', boardId: board.id, details: { title: card.title } },
    onSuccess: async () => {
      markOwn(board.id, card.id)
      await qc.invalidateQueries({ queryKey: ['cards', board.id] })
      onClose()
    },
    onError: () => setConfirming(false),
  })

  function close() {
    liveEdit.end()
    onClose()
  }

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

  const fieldClass = `${baseFieldClass} mt-1 disabled:opacity-60`
  const assigneeKnown = assigneeId === '' || members.data?.some((m) => m.user_id === assigneeId)

  return (
    <Shell label={card.title} onClose={close}>
      <form onSubmit={onSave} className="space-y-4">
        <label className={labelClass}>
          Title
          <input required disabled={!canEdit} value={title} onChange={(e) => {
              liveEdit.start({ cardId: card.id, title: card.title })
              setTitle(e.target.value)
            }} className={fieldClass} />
        </label>
        <label className={labelClass}>
          Description
          <textarea disabled={!canEdit} rows={4} value={description} onChange={(e) => {
              liveEdit.start({ cardId: card.id, title: card.title })
              setDescription(e.target.value)
            }} className={fieldClass} />
        </label>
        <label className={labelClass}>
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
        <label className={labelClass}>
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
            <button type="submit" disabled={save.isPending} className={buttonClass('primary')}>
              Save
            </button>
          )}
          <CloseButton onClose={close} />
          <span className="flex-1" aria-hidden="true" />
          {canDelete && (
            <button
              type="button"
              className={buttonClass('danger')}
              onClick={() => {
                remove.reset()
                setConfirming(true)
              }}
            >
              Delete card
            </button>
          )}
        </div>
      </form>
      <Attachments cardId={card.id} teamId={board.team_id} boardId={board.id} role={role} />
      <Comments cardId={card.id} cardTitle={card.title} teamId={board.team_id} boardId={board.id} role={role} />
      {confirming && (
        <ConfirmDialog
          label="Delete card"
          message="Delete this card? This cannot be undone."
          confirmLabel="Confirm delete"
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate()}
          onCancel={() => setConfirming(false)}
        />
      )}
    </Shell>
  )
}
