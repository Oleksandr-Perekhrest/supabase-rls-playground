import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import {
  closestCenter,
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DroppableContainer,
  type KeyboardCoordinateGetter,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import { arrayMove, horizontalListSortingStrategy, SortableContext, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ErrorBanner } from '../components/ErrorBanner'
import { BoardLiveProvider } from '../live/BoardLiveProvider'
import { LiveSkeleton } from '../live/LiveSkeleton'
import { PresenceRow } from '../live/PresenceRow'
import { addingColumns } from '../live/signals'
import { useLiveMe, useLiveSignals } from '../live/store'
import { useLiveAction } from '../live/useLiveAction'
import { goneItem, markOwn, useCardMotion, useColumnMotion } from '../live/useResultMotion'
import { useShowAction } from '../demo/prefs'
import { useMediaQuery } from '../shell/useMediaQuery'
import { makeAnnouncements, screenReaderInstructions } from './announcements'
import { CardDialog } from '../cards/CardDialog'
import { useMembers, useMyRole } from '../teams/api'
import {
  createColumn,
  deleteBoard,
  publicBoardLink,
  renameBoard,
  setBoardPublic,
  useBoard,
  useBoardMutations,
  useCards,
  useColumns,
  type Board,
  type Card,
  type Column,
} from './api'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { Menu, MenuItem, MenuSeparator } from '../ui/Menu'
import { buttonClass, fieldClass, labelClass } from '../ui/styles'
import { CardFace } from './CardFace'
import { ColumnView } from './ColumnView'
import {
  applyColumnMove,
  applyMove,
  cardsInColumn,
  columnOf,
  dropPlan,
  moveOver,
  planColumnMove,
  toLists,
  type Lists,
} from './moves'

type CollisionArgs = Parameters<CollisionDetection>[0]

const typeOf = (args: CollisionArgs, id: UniqueIdentifier) =>
  args.droppableContainers.find((c) => c.id === id)?.data.current?.type as string | undefined

/**
 * Card drags, after dnd-kit's MultipleContainers example. The card under the pointer wins.
 * Inside a column, a pointer between cards resolves to a neighbouring card (never to the
 * column, which would flicker the draft); below the last card or in an empty column it
 * resolves to the column, so the card lands last. Elsewhere the last target is kept.
 */
function cardCollision(args: CollisionArgs, lastOver: UniqueIdentifier | null) {
  const pointer = args.pointerCoordinates
  // The keyboard sensor moves the collision rect onto the next card and has no pointer.
  if (!pointer) return closestCorners(args)
  const hits = pointerWithin(args)
  const card = hits.find((h) => typeOf(args, h.id) === 'card')
  if (card) return [card]
  const column = hits.find((h) => typeOf(args, h.id) === 'column')
  if (column) {
    const box = args.droppableRects.get(column.id)!
    const rects = args.droppableContainers.flatMap((c) => {
      const rect = args.droppableRects.get(c.id)
      return c.data.current?.type === 'card' && rect && rect.left < box.right && rect.right > box.left
        ? [{ id: c.id, rect }]
        : []
    })
    // Beside a card, in the column's side padding.
    const beside = rects.find((c) => c.rect.top <= pointer.y && pointer.y < c.rect.bottom)
    if (beside) return [{ id: beside.id }]
    const below = rects.filter((c) => c.rect.top > pointer.y).sort((a, b) => a.rect.top - b.rect.top)
    if (below.length === 0) return [{ id: column.id }]
    const above = rects.filter((c) => c.rect.bottom <= pointer.y).sort((a, b) => b.rect.bottom - a.rect.bottom)
    if (above.length === 0) return [{ id: below[0]!.id }]
    // In a gap: take the neighbour on the dragged card's side, so a same-column drop lands in this gap.
    const activeRect = args.droppableRects.get(args.active.id)
    const fromBelow = activeRect ? activeRect.top > pointer.y : true
    return [{ id: fromBelow ? below[0]!.id : above[0]!.id }]
  }
  if (lastOver !== null && args.droppableRects.has(lastOver)) return [{ id: lastOver }]
  return closestCorners(args)
}

/** Column drags only ever target columns. */
function boardCollision(args: CollisionArgs, lastOver: UniqueIdentifier | null) {
  if (args.active.data.current?.type !== 'column') return cardCollision(args, lastOver)
  return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => c.data.current?.type === 'column') })
}

type DroppableContainers = Parameters<KeyboardCoordinateGetter>[1]['context']['droppableContainers']

/**
 * sortableKeyboardCoordinates filters droppables by direction only, so a picked-up column would
 * first land on its own cards. A column drag sees only columns; a card drag sees cards and columns.
 */
const keyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
  const { active, droppableContainers } = args.context
  if (active?.data.current?.type !== 'column') return sortableKeyboardCoordinates(event, args)
  // A DroppableContainersMap of the same class: the getter calls getEnabled() and get() on it.
  const ContainersMap = droppableContainers.constructor as new (entries: [UniqueIdentifier, DroppableContainer][]) => DroppableContainers
  const columnsOnly = new ContainersMap([...droppableContainers].filter(([, c]) => c.data.current?.type === 'column'))
  return sortableKeyboardCoordinates(event, { ...args, context: { ...args.context, droppableContainers: columnsOnly } })
}

/** Whether the dragged card's centre is below the centre of what it is over. */
function isBelow({ active, over }: DragOverEvent): boolean {
  const rect = active.rect.current.translated
  return rect && over ? rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2 : false
}

export function BoardPage() {
  const { boardId = '' } = useParams()
  const board = useBoard(boardId)
  return (
    <main className="flex h-full min-w-0 flex-col gap-4 p-6">
      <ErrorBanner error={board.error} />
      {board.data === null && <p>Board not found, or you do not have access.</p>}
      {board.data && (
        <MemberLiveProvider board={board.data}>
          <BoardView key={board.data.id} board={board.data} />
        </MemberLiveProvider>
      )}
    </main>
  )
}

// Only team members may send or track on a board's live channel (board_live_send); a signed-in
// outsider on a public board listens like an anonymous visitor.
function MemberLiveProvider({ board, children }: { board: Board; children: ReactNode }) {
  const role = useMyRole(board.team_id)
  return (
    <BoardLiveProvider boardId={board.id} receiveOnly={role === null}>
      {children}
    </BoardLiveProvider>
  )
}

function BoardView({ board }: { board: Board }) {
  const role = useMyRole(board.team_id)
  const showAction = useShowAction()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const members = useMembers(board.team_id)
  const memberNames = new Map(members.data?.map((m) => [m.user_id, m.profile?.display_name ?? 'Unknown']))
  const openCardId = searchParams.get('card')
  // Create mode only for a role that may create, unless forbidden mode wants the real insert rejected.
  const createIn = openCardId || !showAction(role, 'card.create') ? null : searchParams.get('new')
  const columns = useColumns(board.id)
  const cards = useCards(board.id)
  const { move, moveColumn } = useBoardMutations(board.id)
  const cardMotion = useCardMotion(board.id, cards.data)
  const columnMotion = useColumnMotion(board.id, columns.data)
  const [activeId, setActiveId] = useState<string | null>(null)
  // The drag draft: local column order while a card is dragged. Server data applies on drop or cancel.
  const [draft, setDraftState] = useState<Lists | null>(null)
  const draftRef = useRef<Lists | null>(null)
  const lastOver = useRef<UniqueIdentifier | null>(null)
  const collision = useCallback<CollisionDetection>((args) => boardCollision(args, lastOver.current), [])
  const [copied, setCopied] = useState(false)
  const linkRef = useRef<HTMLInputElement>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const columnFormRef = useRef<HTMLFormElement>(null)
  const [moreRight, setMoreRight] = useState(false)
  const menuRef = useRef<HTMLButtonElement>(null)
  const skipRestore = useRef(false)
  const [renaming, setRenaming] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [name, setName] = useState(board.name)
  const [addingColumn, setAddingColumn] = useState(false)
  const [columnName, setColumnName] = useState('')
  const signals = useLiveSignals(board.id)
  const me = useLiveMe()
  const columnSkeletons = addingColumns(signals, me)
  const addColumnLive = useLiveAction('column.add')
  const cardMoveLive = useLiveAction('card.move')
  const columnMoveLive = useLiveAction('column.move')
  useEffect(() => {
    if (addingColumn) addColumnLive.start({})
    else addColumnLive.end()
  }, [addingColumn, addColumnLive])

  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    // Enter stays free so a focused card opens its dialog; Space picks the card up.
    useSensor(KeyboardSensor, {
      coordinateGetter: keyboardCoordinates,
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Tab'] },
      scrollBehavior: reduceMotion ? 'auto' : 'smooth',
    }),
  )

  const rename = useMutation({
    mutationFn: (n: string) => renameBoard(board.id, n),
    meta: { action: 'board.rename', boardId: board.id },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['board', board.id] }),
        qc.invalidateQueries({ queryKey: ['boards', board.team_id] }),
      ])
      setRenaming(false)
    },
  })
  const remove = useMutation({
    mutationFn: () => deleteBoard(board.id),
    meta: { action: 'board.delete', boardId: board.id },
    onSuccess: async () => {
      qc.removeQueries({ queryKey: ['board', board.id] })
      await qc.invalidateQueries({ queryKey: ['boards', board.team_id] })
      void navigate(`/teams/${board.team_id}`)
    },
  })
  const publish = useMutation({
    mutationFn: (isPublic: boolean) => setBoardPublic(board.id, isPublic),
    meta: { action: 'board.publish', boardId: board.id },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['board', board.id] }),
        qc.invalidateQueries({ queryKey: ['boards', board.team_id] }),
      ])
    },
  })
  const addColumn = useMutation({
    mutationFn: (n: string) => createColumn(board.id, n),
    meta: { action: 'column.create', boardId: board.id },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['columns', board.id] })
      setColumnName('')
      setAddingColumn(false)
    },
  })

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(publicBoardLink(board.id))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      linkRef.current?.select()
    }
  }

  function setDraft(next: Lists | null) {
    draftRef.current = next
    setDraftState(next)
  }

  function endDrag() {
    cardMoveLive.end()
    columnMoveLive.end()
    setActiveId(null)
    setDraft(null)
    lastOver.current = null
  }

  function onDragStart(e: DragStartEvent) {
    lastOver.current = null
    setActiveId(String(e.active.id))
    const dragged = String(e.active.id)
    if (e.active.data.current?.type === 'column') {
      columnMoveLive.start({ columnId: dragged, title: columns.data?.find((c) => c.id === dragged)?.name })
    } else {
      cardMoveLive.start({ cardId: dragged, title: cards.data?.find((c) => c.id === dragged)?.title })
    }
    if (e.active.data.current?.type === 'card' && cards.data && columns.data) {
      setDraft(toLists(cards.data, columns.data.map((c) => c.id)))
    }
  }

  function onDragOver(e: DragOverEvent) {
    const { active, over } = e
    if (over) lastOver.current = over.id
    const current = draftRef.current
    if (!over || !current || active.data.current?.type !== 'card') return
    const overType = over.data.current?.type
    if (overType !== 'card' && overType !== 'column') return
    const id = String(active.id)
    const overId = String(over.id)
    const overColumn = overType === 'column' ? overId : columnOf(current, overId)
    // Within one column the sortable strategy already shows the shift; the draft only changes across columns.
    if (overColumn === undefined || overColumn === columnOf(current, id)) return
    const next = moveOver(current, id, { id: overId, type: overType }, isBelow(e))
    if (next) setDraft(next)
  }

  function onColumnDragEnd({ active, over }: DragEndEvent) {
    if (!over || over.data.current?.type !== 'column' || !columns.data) return
    const id = String(active.id)
    const position = planColumnMove(columns.data, id, String(over.id))
    if (position === null) return
    const from = columns.data.find((c) => c.id === id)!.position
    markOwn(board.id, id)
    // Synchronous, like a card drop: the columns must not flash back to the old order.
    qc.setQueryData<Column[]>(['columns', board.id], (old) => old && applyColumnMove(old, id, position))
    moveColumn.mutate({ columnId: id, position, from })
  }

  function onDragEnd(e: DragEndEvent) {
    const { active, over } = e
    if (active.data.current?.type === 'column') {
      onColumnDragEnd(e)
      endDrag()
      return
    }
    const current = draftRef.current
    const id = String(active.id)
    const overType = over?.data.current?.type
    if (over && current && cards.data && active.data.current?.type === 'card' && (overType === 'card' || overType === 'column')) {
      const overId = String(over.id)
      let lists = current
      const column = columnOf(current, id)
      if (overType === 'card' && column !== undefined && column === columnOf(current, overId)) {
        // Same column: sortable semantics, matching the shift the user saw.
        const list = current[column]!
        lists = { ...current, [column]: arrayMove(list, list.indexOf(id), list.indexOf(overId)) }
      } else {
        lists = moveOver(current, id, { id: overId, type: overType }, isBelow(e)) ?? current
      }
      const plan = dropPlan(cards.data, lists, id)
      if (plan) {
        // dropPlan found the card in cards.data. Its server place is the rollback target.
        const moved = cards.data.find((c) => c.id === id)!
        const from = { columnId: moved.column_id, position: moved.position }
        markOwn(board.id, id) // before the cache write: the diff runs right after it
        // Synchronous, before the draft clears: onMutate awaits cancelQueries, which would flash the old order.
        qc.setQueryData<Card[]>(['cards', board.id], (old) => old && applyMove(old, id, plan.columnId, plan.position))
        move.mutate({ cardId: id, columnId: plan.columnId, position: plan.position, from })
      }
    }
    endDrag()
  }

  function submit(e: FormEvent, fn: () => void) {
    e.preventDefault()
    fn()
  }

  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const update = () => setMoreRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    Array.from(el.children).forEach((c) => ro.observe(c))
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
    }
  }, [columns.data?.length, addingColumn])

  useEffect(() => {
    if (addingColumn) columnFormRef.current?.scrollIntoView({ inline: 'end', block: 'nearest' })
  }, [addingColumn])

  const activeCard = activeId ? cards.data?.find((c) => c.id === activeId) : undefined
  const activeColumn = activeId ? columns.data?.find((c) => c.id === activeId) : undefined
  const byId = new Map(cards.data?.map((c) => [c.id, c]))
  // While dragging, columns follow the draft; ids deleted mid-drag are skipped.
  const columnCards = (columnId: string): Card[] =>
    draft
      ? (draft[columnId] ?? []).flatMap((cardId) => byId.get(cardId) ?? [])
      : cardsInColumn(cards.data ?? [], columnId)
  // Columns others just deleted stay in their slot while they collapse.
  const goneColumns = [...columnMotion]
    .filter(([, kind]) => kind === 'deleted')
    .flatMap(([id]) => goneItem<Column>(id) ?? [])
  const columnIds = new Set(columns.data?.map((c) => c.id))
  const columnsWithGone =
    goneColumns.length === 0 ? (columns.data ?? []) : [...(columns.data ?? []), ...goneColumns].sort((a, b) => a.position - b.position)
  const nameOf = (id: string | null) => (id ? (memberNames.get(id) ?? 'Former member') : null)
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 title={board.name} className="min-w-0 max-w-full truncate font-sign text-3xl font-bold uppercase tracking-wide">
          {board.name}
        </h1>
        <PresenceRow boardId={board.id} />
        {board.is_public && (
          <>
            <span className="border border-allowed px-2 py-0.5 font-sign text-sm font-semibold uppercase tracking-wider text-allowed">
              Public
            </span>
            <label className="flex min-w-0 max-w-full flex-wrap items-center gap-2 font-body text-sm">
              Public link
              <input
                ref={linkRef}
                readOnly
                value={publicBoardLink(board.id)}
                onFocus={(e) => e.currentTarget.select()}
                className={`${fieldClass} min-w-40 flex-1 max-w-80 !py-1 !text-xs`}
              />
            </label>
            <button type="button" className={buttonClass('secondary', 'sm')} onClick={() => void copyLink()}>
              {copied ? 'Copied' : 'Copy link'}
            </button>
          </>
        )}
        {(showAction(role, 'board.rename') || showAction(role, 'board.delete') || showAction(role, 'board.publish')) && (
          <Menu
            label="Board menu"
            align="start"
            triggerRef={menuRef}
            onCloseAutoFocus={(e) => {
              if (skipRestore.current) e.preventDefault()
              skipRestore.current = false
            }}
          >
            {showAction(role, 'board.rename') && (
              <MenuItem
                onSelect={() => {
                  skipRestore.current = true // the inline form autofocuses its input
                  setName(board.name)
                  rename.reset()
                  setRenaming(true)
                }}
              >
                Rename board
              </MenuItem>
            )}
            {showAction(role, 'board.publish') && (
              <MenuItem
                onSelect={() => {
                  publish.reset()
                  publish.mutate(!board.is_public)
                }}
              >
                {board.is_public ? 'Make board private' : 'Make board public'}
              </MenuItem>
            )}
            {showAction(role, 'board.delete') && (
              <>
                <MenuSeparator />
                <MenuItem
                  danger
                  onSelect={() => {
                    remove.reset()
                    setConfirmDelete(true)
                  }}
                >
                  Delete board
                </MenuItem>
              </>
            )}
          </Menu>
        )}
        {showAction(role, 'column.create') && !addingColumn && (
          <button
            type="button"
            className={buttonClass('secondary', 'sm')}
            onClick={() => {
              addColumn.reset()
              setAddingColumn(true)
            }}
          >
            Add column
          </button>
        )}
      </div>
      {renaming && (
        <form onSubmit={(e) => submit(e, () => rename.mutate(name.trim()))} className="flex items-end gap-2">
          <label className={`${labelClass} max-w-sm flex-1`}>
            Board name
            <input
              required
              autoFocus
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`${fieldClass} mt-1`}
            />
          </label>
          <button type="submit" disabled={rename.isPending} className={buttonClass('primary')}>
            Save
          </button>
          <button type="button" className={buttonClass('secondary')} onClick={() => setRenaming(false)}>
            Cancel
          </button>
        </form>
      )}
      {confirmDelete && (
        <ConfirmDialog
          label="Delete board"
          confirmLabel="Delete board"
          returnFocusRef={menuRef}
          message={`Delete "${board.name}" with all its columns and cards? This cannot be undone.`}
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate()}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
      <ErrorBanner error={rename.error ?? publish.error ?? columns.error ?? cards.error ?? move.error ?? moveColumn.error} />
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={endDrag}
        accessibility={{
          announcements: makeAnnouncements(() => ({
            cards: cards.data ?? [],
            columns: columns.data ?? [],
            lists: draft,
          })),
          screenReaderInstructions,
        }}
      >
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {moreRight && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-ground to-transparent" />
        )}
        <div ref={scrollerRef} data-testid="board-scroller" className="flex min-h-0 min-w-0 flex-1 snap-x snap-mandatory items-stretch gap-5 overflow-x-auto overflow-y-hidden pb-4 sm:snap-none">
          {columns.isPending &&
            [0, 1, 2].map((i) => (
              <div key={i} aria-hidden="true" className="h-40 w-[300px] shrink-0 animate-pulse bg-column" />
            ))}
          <SortableContext items={columns.data?.map((c) => c.id) ?? []} strategy={horizontalListSortingStrategy}>
            {columnsWithGone.map((column) =>
              !columnIds.has(column.id) ? (
                <div
                  key={column.id}
                  aria-hidden="true"
                  className="motion-column-deleted h-40 w-[300px] shrink-0 bg-column px-2 py-1 font-sign text-base font-bold uppercase tracking-wider text-column-head-ink"
                >
                  <span className="block truncate bg-column-head">{column.name}</span>
                </div>
              ) : (
              <ColumnView
                key={column.id}
                boardId={board.id}
                column={column}
                cards={columnCards(column.id)}
                cardMotion={cardMotion}
                motion={columnMotion.get(column.id)}
                role={role}
                memberNames={memberNames}
                onOpenCard={(cardId) => setSearchParams({ card: cardId })}
                onAddCard={(columnId) => setSearchParams({ new: columnId })}
              />
              ),
            )}
          </SortableContext>
          {showAction(role, 'column.create') &&
            (addingColumn ? (
              <form
                ref={columnFormRef}
                onSubmit={(e) => submit(e, () => addColumn.mutate(columnName.trim()))}
                className="w-[300px] shrink-0 space-y-2 bg-column p-3"
              >
                <label className={labelClass}>
                  Column name
                  <input
                    required
                    autoFocus
                    value={columnName}
                    onChange={(e) => setColumnName(e.target.value)}
                    className={`${fieldClass} mt-1`}
                  />
                </label>
                <ErrorBanner error={addColumn.error} />
                <div className="flex gap-2">
                  <button type="submit" disabled={addColumn.isPending} className={buttonClass('primary', 'sm')}>
                    Add
                  </button>
                  <button type="button" className={buttonClass('secondary', 'sm')} onClick={() => setAddingColumn(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : null)}
          {columnSkeletons.map((label, i) => (
            <LiveSkeleton key={`${label}-${i}`} label={label} verb="adding a column" column />
          ))}
        </div>
        </div>
        <DragOverlay dropAnimation={reduceMotion ? null : undefined}>
          {activeCard ? (
            <div data-testid="drag-overlay" className="rotate-2 shadow-xl motion-reduce:rotate-0">
              <CardFace title={activeCard.title} assigneeName={nameOf(activeCard.assignee_id)} />
            </div>
          ) : activeColumn ? (
            <div
              data-testid="column-drag-overlay"
              className="w-[300px] rotate-1 bg-column-head px-2 py-1 font-sign text-base font-bold uppercase tracking-wider text-column-head-ink shadow-xl motion-reduce:rotate-0"
            >
              <span className="block truncate">{activeColumn.name}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
      {openCardId && (
        <CardDialog
          key={openCardId}
          board={board}
          cardId={openCardId}
          onClose={() => setSearchParams({}, { replace: true })}
        />
      )}
      {createIn && (
        <CardDialog
          key={`new-${createIn}`}
          board={board}
          createIn={createIn}
          onClose={() => setSearchParams({}, { replace: true })}
          onCreated={(id) => setSearchParams({ card: id }, { replace: true })}
        />
      )}
    </>
  )
}
