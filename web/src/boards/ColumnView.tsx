import { useEffect, useRef, useState, type FormEvent } from 'react'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ErrorBanner } from '../components/ErrorBanner'
import { useShowAction } from '../demo/prefs'
import type { Role } from '../lib/types'
import { createCard, deleteColumn, renameColumn, type Card, type Column } from './api'
import { CardFace } from './CardFace'
import { CardTile } from './CardTile'
import { useLiveAction } from '../live/useLiveAction'
import { goneItem, markOwn, useFlip } from '../live/useResultMotion'
import type { CardChange, ColumnChange } from '../live/changes'
import { LiveSkeleton } from '../live/LiveSkeleton'
import { LiveTag } from '../live/LiveTag'
import { addingCards, columnTag } from '../live/signals'
import { useLiveMe, useLiveSignals } from '../live/store'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { GripIcon } from '../ui/icons'
import { Menu, MenuItem } from '../ui/Menu'
import { buttonClass, fieldClass } from '../ui/styles'

type Props = {
  boardId: string
  column: Column
  cards: Card[]
  /** Card ids others just changed, with how. */
  cardMotion: ReadonlyMap<string, CardChange['kind']>
  /** How others just changed this column. */
  motion: ColumnChange['kind'] | undefined
  role: Role | null
  memberNames: Map<string, string>
  onOpenCard: (cardId: string) => void
}

export function ColumnView({ boardId, column, cards, cardMotion, motion, role, memberNames, onOpenCard }: Props) {
  const qc = useQueryClient()
  const showAction = useShowAction()
  const canEditColumn = showAction(role, 'column.edit')
  // One node for both roles: the card drop target and the sortable column. Disabling only
  // `draggable` keeps it a card drop target for users who may not move columns.
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging, isOver, active } =
    useSortable({ id: column.id, data: { type: 'column' }, disabled: { draggable: !canEditColumn, droppable: false } })
  const menuRef = useRef<HTMLButtonElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  // The slide runs on the inner wrapper: the section carries dnd-kit's own transform.
  useFlip(innerRef, column.id, motion === 'moved')
  const skipRestore = useRef(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(column.name)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const signals = useLiveSignals(boardId)
  const me = useLiveMe()
  const tag = columnTag(signals, column.id, me)
  const skeletons = addingCards(signals, column.id, me)
  const addLive = useLiveAction('card.add')
  const renameLive = useLiveAction('column.rename')
  // The signal runs for as long as the composer or the rename form is open.
  useEffect(() => {
    if (adding) addLive.start({ columnId: column.id })
    else addLive.end()
  }, [adding, column.id, addLive])
  useEffect(() => {
    if (renaming) renameLive.start({ columnId: column.id, title: column.name })
    else renameLive.end()
    // The title is a snapshot from the moment the form opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renaming, column.id, renameLive])

  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['columns', boardId] }),
    qc.invalidateQueries({ queryKey: ['cards', boardId] }),
  ])
  const rename = useMutation({
    mutationFn: (n: string) => renameColumn(column.id, n),
    meta: { action: 'column.edit', boardId },
    onSuccess: async () => {
      await refresh()
      setRenaming(false)
    },
  })
  const remove = useMutation({
    mutationFn: () => deleteColumn(column.id),
    meta: { action: 'column.delete', boardId },
    onSuccess: () => {
      markOwn(boardId, column.id)
      for (const c of cards) markOwn(boardId, c.id)
      return refresh()
    },
  })
  const add = useMutation({
    mutationFn: (t: string) => createCard(boardId, column.id, t),
    meta: { action: 'card.create', boardId },
    onSuccess: async (rows) => {
      for (const r of rows) markOwn(boardId, r.id)
      await refresh()
      setTitle('')
      setAdding(false)
    },
  })

  const canEdit = showAction(role, 'card.move')
  const canDeleteColumn = showAction(role, 'column.delete')
  const canAddCard = showAction(role, 'card.create')

  function onRename(e: FormEvent) {
    e.preventDefault()
    rename.mutate(name.trim())
  }
  function onAdd(e: FormEvent) {
    e.preventDefault()
    add.mutate(title.trim())
  }

  // Includes cards someone else just deleted while they fade out, so the empty note waits for them.
  const shownCards = withGone(cards, cardMotion, column.id)
  return (
    <section
      ref={setNodeRef}
      role="region"
      aria-label={column.name}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`flex max-h-full min-h-0 w-[300px] shrink-0 snap-start flex-col bg-column ${
        isOver && active?.data.current?.type === 'card' ? 'outline outline-2 outline-accent' : ''
      } ${isDragging ? 'outline-dashed outline-2 outline-line *:opacity-0' : ''}`}
    >
      <div ref={innerRef} className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 bg-column-head px-2 py-1 text-column-head-ink">
        {canEditColumn && (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={`Move column ${column.name}`}
            className="inline-flex shrink-0 cursor-grab touch-none items-center rounded-none p-1"
          >
            <GripIcon size={16} />
          </button>
        )}
        {renaming ? (
          <form onSubmit={onRename} className="flex min-w-0 gap-1">
            <input
              aria-label="Column name"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`${fieldClass} !w-32 !px-1 !py-0.5 !text-sm`}
            />
            <button type="submit" className={buttonClass('primary', 'sm')}>
              Save
            </button>
            <button type="button" className={buttonClass('secondary', 'sm')} onClick={() => setRenaming(false)}>
              Cancel
            </button>
          </form>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2 font-sign text-base font-bold uppercase tracking-wider">
            <h2 title={column.name} className="min-w-0 truncate">
              {column.name}
            </h2>
            <span className="bg-accent px-1.5 text-sm font-semibold text-on-accent">{cards.length}</span>
          </div>
        )}
        {(canEditColumn || canDeleteColumn || canAddCard) && (
          <Menu
            label="Column menu"
            portal={false}
            triggerRef={menuRef}
            onCloseAutoFocus={(e) => {
              if (skipRestore.current) e.preventDefault()
              skipRestore.current = false
            }}
          >
            {canAddCard && (
              <MenuItem
                onSelect={() => {
                  skipRestore.current = true // the inline form autofocuses its input
                  add.reset()
                  // An already open form keeps its input mounted, so autoFocus will not run again.
                  if (adding) {
                    requestAnimationFrame(() => {
                      titleRef.current?.focus()
                      titleRef.current?.scrollIntoView({ block: 'nearest' })
                    })
                  }
                  setAdding(true)
                }}
              >
                Add card
              </MenuItem>
            )}
            {canEditColumn && (
              <MenuItem
                onSelect={() => {
                  skipRestore.current = true // the inline form autofocuses its input
                  setName(column.name)
                  rename.reset()
                  setRenaming(true)
                }}
              >
                Rename column
              </MenuItem>
            )}
            {canDeleteColumn && (
              <MenuItem
                danger
                onSelect={() => {
                  remove.reset()
                  setConfirmDelete(true)
                }}
              >
                Delete column
              </MenuItem>
            )}
          </Menu>
        )}
      </div>
      {confirmDelete && (
        <ConfirmDialog
          label="Delete column"
          returnFocusRef={menuRef}
          confirmLabel="Delete column"
          message={`Delete "${column.name}" with all its cards and their comments? This cannot be undone.`}
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate()}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
      {tag && <LiveTag tag={tag} />}
      <ErrorBanner error={rename.error ?? add.error} />
      <div data-testid="column-scroll" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
      <SortableContext items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
        <ul className="flex flex-1 flex-col gap-2">
          {shownCards.length === 0 && <li className="px-1 py-2 text-sm text-muted">No cards yet</li>}
          {shownCards.map((card) =>
            cardMotion.get(card.id) === 'deleted' && !cards.some((c) => c.id === card.id) ? (
              <li key={card.id} aria-hidden="true" className="motion-deleted">
                <CardFace title={card.title} assigneeName={null} />
              </li>
            ) : (
            <CardTile
              key={card.id}
              boardId={boardId}
              card={card}
              motion={cardMotion.get(card.id)}
              disabled={!canEdit}
              assigneeName={card.assignee_id ? (memberNames.get(card.assignee_id) ?? 'Former member') : null}
              onOpen={() => onOpenCard(card.id)} />
            ),
          )}
        </ul>
      </SortableContext>
      {skeletons.map((label, i) => (
        <LiveSkeleton key={`${label}-${i}`} label={label} verb="adding a card" />
      ))}
      {canAddCard &&
        (adding ? (
          <form onSubmit={onAdd} className="space-y-2">
            <input
              ref={titleRef}
              aria-label="Card title"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={`${fieldClass} !py-1 !text-sm`}
            />
            <div className="flex gap-2">
              <button type="submit" disabled={add.isPending} className={buttonClass('primary', 'sm')}>
                Add
              </button>
              <button type="button" className={buttonClass('secondary', 'sm')} onClick={() => setAdding(false)}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            className={`${buttonClass('ghost', 'sm')} !justify-start text-muted`}
            onClick={() => {
              add.reset()
              setAdding(true)
            }}
          >
            Add card
          </button>
        ))}
      </div>
      </div>
    </section>
  )
}

/** The column's cards plus the ones others just deleted, in position order, so they can fade out in place. */
function withGone(cards: Card[], motion: ReadonlyMap<string, CardChange['kind']>, columnId: string): Card[] {
  const gone = [...motion]
    .filter(([, kind]) => kind === 'deleted')
    .flatMap(([id]) => goneItem<Card>(id) ?? [])
    .filter((c) => c.column_id === columnId)
  return gone.length === 0 ? cards : [...cards, ...gone].sort((a, b) => a.position - b.position)
}
