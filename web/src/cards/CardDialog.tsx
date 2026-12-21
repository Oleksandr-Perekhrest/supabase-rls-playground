import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useBlocker } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { cardsInColumn } from '../boards/moves'
import { createCard, useBoardMutations, useCards, useColumns, type Board, type Card } from '../boards/api'
import { ErrorBanner } from '../components/ErrorBanner'
import { useCardExpanded, useShowAction } from '../demo/prefs'
import { useLiveAction } from '../live/useLiveAction'
import { markOwn } from '../live/useResultMotion'
import { positionForDrop } from '../lib/position'
import { useMembers, useMyRole } from '../teams/api'
import { deleteCard, updateCard } from './api'
import { Attachments } from './Attachments'
import { Comments } from './Comments'
import { isCardDirty, type CardDraft } from './dirty'
import { DialogHeader } from './DialogHeader'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { Modal } from '../ui/Modal'
import { buttonClass, fieldClass as baseFieldClass, labelClass } from '../ui/styles'

// Exactly one of cardId (edit mode) and createIn (create mode, the preselected column) is set.
type Props = {
  board: Board
  cardId?: string
  createIn?: string
  onClose: () => void
}

export function CardDialog({ board, cardId, createIn, onClose }: Props) {
  const cards = useCards(board.id)
  const columns = useColumns(board.id)
  // The link's column is checked once, when the form opens. Later the form owns its column: another person
  // deleting that column must not swap a half-typed form for "not found" (CreateForm falls back instead).
  const [createFound, setCreateFound] = useState<boolean | null>(null)
  if (createIn !== undefined && createFound === null && columns.data) {
    setCreateFound(columns.data.some((c) => c.id === createIn))
  }
  if (createIn !== undefined) {
    if (createFound === null) return null
    if (!createFound) {
      return (
        <NotFound title="Column not found" onClose={onClose} message="This column does not exist, or you do not have access." />
      )
    }
    return <CreateForm board={board} columnId={createIn} onClose={onClose} />
  }
  const card = cards.data?.find((c) => c.id === cardId)
  if (!cards.data) return null
  if (!card) {
    return <NotFound title="Card not found" onClose={onClose} message="This card does not exist, or you do not have access." />
  }
  return <CardForm board={board} card={card} onClose={onClose} />
}

function NotFound({ title, message, onClose }: { title: string; message: string; onClose: () => void }) {
  return (
    <Shell
      label={title}
      title={title}
      onClose={onClose}
      details={<p className="font-body text-sm">{message}</p>}
    />
  )
}

/**
 * Close, and any navigation away (Back included), asks first while the form is dirty. `end` ends the live
 * signal, `close` navigates the dialog shut; `exit` does both. Every close the dialog makes itself (save,
 * delete, create, Discard, a clean Close) goes through `exit`, so the blocker lets that navigation through.
 * A mutation can finish after the dialog closed (TanStack runs its onSuccess after unmount): `isClosed`
 * tells it not to act on a dialog that is gone.
 */
function useDiscardGuard(dirty: boolean, { end, close }: { end: () => void; close: () => void }) {
  const [discarding, setDiscarding] = useState(false)
  const closedRef = useRef(false)
  useEffect(() => {
    closedRef.current = false
    return () => {
      closedRef.current = true
    }
  }, [])
  // A reload, a closed tab or a Back off the site skips the router: let the browser ask instead.
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      !closedRef.current &&
      (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search),
  )
  const exit = () => {
    closedRef.current = true
    end()
    close()
  }
  return {
    close: () => (dirty ? setDiscarding(true) : exit()),
    exit,
    isClosed: () => closedRef.current,
    confirm: (discarding || blocker.state === 'blocked') && (
      <ConfirmDialog
        label="Discard changes?"
        message="You have unsaved changes on this card."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        onConfirm={() => {
          setDiscarding(false)
          if (blocker.state === 'blocked') {
            // The navigation is already under way: let it through instead of closing on top of it.
            closedRef.current = true
            end()
            blocker.proceed()
          } else {
            exit()
          }
        }}
        onCancel={() => {
          setDiscarding(false)
          if (blocker.state === 'blocked') blocker.reset()
        }}
      />
    ),
  }
}

function Shell({
  label,
  title,
  onClose,
  details,
  comments,
}: {
  label: string
  title: string
  onClose: () => void
  details: ReactNode
  comments?: ReactNode
}) {
  const [expanded, setExpanded] = useCardExpanded()
  // Modal's center variant sets w-full max-w-lg and BASE a transition list: override them with important
  // utilities so the stylesheet order cannot decide.
  const size = expanded
    ? '!w-[min(1100px,95vw)] !max-w-none h-[90dvh] overflow-y-auto lg:overflow-hidden'
    : 'max-w-xl overflow-y-auto'
  return (
    <Modal
      label={label}
      open
      onClose={onClose}
      className={`${size} !transition-[opacity,translate,width,height] motion-reduce:!transition-none`}
    >
      <div className={expanded ? 'lg:flex lg:h-full lg:flex-col' : undefined}>
        <DialogHeader title={title} expanded={expanded} onToggleExpand={() => setExpanded(!expanded)} onClose={onClose} />
        <div className={expanded && comments ? 'lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-2' : undefined}>
          <div className={`space-y-5 p-5 ${expanded ? 'lg:overflow-y-auto' : ''}`}>{details}</div>
          {comments && (
            <div className={`flex flex-col ${expanded ? 'lg:min-h-0 lg:border-l lg:border-line' : ''}`}>{comments}</div>
          )}
        </div>
      </div>
    </Modal>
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
  const [commentsDirty, setCommentsDirty] = useState(false)
  // Snapshot at mount: the live card changes under Realtime, which must not make an untouched form dirty.
  const [saved, setSaved] = useState<CardDraft>(() => ({
    title: card.title,
    description: card.description,
    assigneeId: card.assignee_id ?? '',
  }))
  const liveEdit = useLiveAction('card.edit')
  const commentsDirtyRef = useRef(false)
  useEffect(() => {
    commentsDirtyRef.current = commentsDirty
  })

  const canEdit = showAction(role, 'card.edit')
  const canDelete = showAction(role, 'card.delete', { isCreator: card.created_by === user?.id })

  const formDirty = isCardDirty(saved, { title, description, assigneeId })
  const guard = useDiscardGuard(commentsDirty || formDirty, { end: liveEdit.end, close: onClose })

  const save = useMutation({
    mutationFn: (draft: CardDraft) =>
      updateCard(card.id, { title: draft.title, description: draft.description, assignee_id: draft.assigneeId || null }),
    meta: { action: 'card.edit', boardId: board.id, details: { title: card.title } },
    onSuccess: async (_rows, draft) => {
      markOwn(board.id, card.id)
      await qc.invalidateQueries({ queryKey: ['cards', board.id] })
      // Closed meanwhile (Discard), maybe with another card open now: that one is not ours to close.
      if (guard.isClosed()) return
      // An unsent comment would be lost silently: stay open, with the card saved.
      if (commentsDirtyRef.current) setSaved(draft)
      else guard.exit()
    },
    onSettled: () => liveEdit.end(),
  })
  const remove = useMutation({
    mutationFn: () => deleteCard(card.id),
    meta: { action: 'card.delete', boardId: board.id, details: { title: card.title } },
    onSuccess: async () => {
      markOwn(board.id, card.id)
      await qc.invalidateQueries({ queryKey: ['cards', board.id] })
      if (!guard.isClosed()) guard.exit()
    },
    onError: () => setConfirming(false),
  })

  function onSave(e: FormEvent) {
    e.preventDefault()
    save.mutate({ title: title.trim(), description, assigneeId })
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
    <Shell
      label={card.title}
      title={card.title}
      onClose={guard.close}
      details={
        <>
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
              <span role="status" className="font-body text-sm text-muted">
                {save.isSuccess && !formDirty ? 'Saved' : ''}
              </span>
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
          {guard.confirm}
        </>
      }
      comments={
        <Comments
          cardId={card.id}
          cardTitle={card.title}
          teamId={board.team_id}
          boardId={board.id}
          role={role}
          onDirtyChange={setCommentsDirty}
        />
      }
    />
  )
}

function CreateForm({
  board,
  columnId: initialColumnId,
  onClose,
}: {
  board: Board
  columnId: string
  onClose: () => void
}) {
  const qc = useQueryClient()
  const members = useMembers(board.team_id)
  const columns = useColumns(board.id)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [assigneeId, setAssigneeId] = useState('')
  const [columnId, setColumnId] = useState(initialColumnId)
  // Someone else deleted the chosen column: move the form to the first column left, keeping the draft.
  const fallback = columns.data?.[0]?.id
  if (columns.data && !columns.data.some((c) => c.id === columnId) && fallback) setColumnId(fallback)
  const liveAdd = useLiveAction('card.add')
  // Others see a skeleton in the chosen column for as long as this form is open.
  useEffect(() => {
    liveAdd.start({ columnId })
  }, [columnId, liveAdd])

  const guard = useDiscardGuard(isCardDirty(null, { title, description, assigneeId }), {
    end: liveAdd.end,
    close: onClose,
  })

  const create = useMutation({
    mutationFn: () =>
      createCard(board.id, columnId, { title: title.trim(), description, assigneeId: assigneeId || null }),
    meta: { action: 'card.create', boardId: board.id },
    onSuccess: async (rows) => {
      const id = rows[0]!.id // expectRows throws on an empty result
      markOwn(board.id, id)
      // Refetch first, so the new tile is already on the board when the dialog closes.
      await qc.invalidateQueries({ queryKey: ['cards', board.id] })
      liveAdd.end()
      // Saved: close the dialog (also when the user asked to close or discard while it was saving).
      if (!guard.isClosed()) guard.exit()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    create.mutate()
  }

  const fieldClass = `${baseFieldClass} mt-1 disabled:opacity-60`
  const columnName = columns.data?.find((c) => c.id === columnId)?.name ?? ''

  return (
    <Shell
      label="New card"
      title={`New card in ${columnName}`}
      onClose={guard.close}
      details={
        <>
          <form onSubmit={onSubmit}>
            {/* Locked while creating: edits made now would not be part of the card being created. */}
            <fieldset disabled={create.isPending} className="space-y-4">
              <label className={labelClass}>
                Title
                <input required data-autofocus value={title} onChange={(e) => setTitle(e.target.value)} className={fieldClass} />
              </label>
              <label className={labelClass}>
                Description
                <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className={fieldClass} />
              </label>
              <label className={labelClass}>
                Assignee
                <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className={fieldClass}>
                  <option value="">Unassigned</option>
                  {members.data?.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.profile?.display_name ?? 'Unknown'}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Column
                <select value={columnId} onChange={(e) => setColumnId(e.target.value)} className={fieldClass}>
                  {columns.data?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <ErrorBanner error={create.error} />
              <button type="submit" disabled={!columns.data?.length} className={buttonClass('primary')}>
                Create card
              </button>
            </fieldset>
          </form>
          {guard.confirm}
        </>
      }
    />
  )
}
