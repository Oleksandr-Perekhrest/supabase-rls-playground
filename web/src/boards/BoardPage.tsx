import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ErrorBanner } from '../components/ErrorBanner'
import { useShowAction } from '../demo/prefs'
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
} from './api'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { Menu, MenuItem, MenuSeparator } from '../ui/Menu'
import { buttonClass, fieldClass, labelClass } from '../ui/styles'
import { CardFace } from './CardFace'
import { ColumnView } from './ColumnView'
import { cardsInColumn, planMove } from './moves'
import { useBoardRealtime } from './useBoardRealtime'

// Prefer the card under the pointer, then the column, so empty columns are valid drop targets.
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  const card = hits.find((h) => args.droppableContainers.find((c) => c.id === h.id)?.data.current?.type === 'card')
  if (card) return [card]
  if (hits.length > 0) return hits
  return rectIntersection(args)
}

export function BoardPage() {
  const { boardId = '' } = useParams()
  const board = useBoard(boardId)
  return (
    <main className="flex h-full min-w-0 flex-col gap-4 p-6">
      <ErrorBanner error={board.error} />
      {board.data === null && <p>Board not found, or you do not have access.</p>}
      {board.data && <BoardView board={board.data} />}
    </main>
  )
}

function BoardView({ board }: { board: Board }) {
  const role = useMyRole(board.team_id)
  const showAction = useShowAction()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  useBoardRealtime(board.id)
  const members = useMembers(board.team_id)
  const memberNames = new Map(members.data?.map((m) => [m.user_id, m.profile?.display_name ?? 'Unknown']))
  const openCardId = searchParams.get('card')
  const columns = useColumns(board.id)
  const cards = useCards(board.id)
  const { move } = useBoardMutations(board.id)
  const [activeId, setActiveId] = useState<string | null>(null)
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

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    // Enter stays free so a focused card opens its dialog; Space picks the card up.
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Tab'] },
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

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id))
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null)
    const { active, over } = e
    if (!over || !cards.data) return
    const activeId = String(active.id)
    const moved = cards.data.find((c) => c.id === activeId)
    if (!moved) return
    const overId = String(over.id)
    let columnId: string
    let index: number
    if (over.data.current?.type === 'column') {
      columnId = overId
      index = cards.data.filter((c) => c.column_id === columnId && c.id !== activeId).length
    } else {
      const target = cards.data.find((c) => c.id === overId)
      if (!target) return
      columnId = target.column_id
      const list = cards.data
        .filter((c) => c.column_id === columnId)
        .sort((a, b) => a.position - b.position)
      const overIndex = list.findIndex((c) => c.id === overId)
      if (columnId === moved.column_id) {
        // Same column: the card takes the slot of the card it was dropped on.
        index = overIndex
      } else {
        const rect = active.rect.current.translated
        const below = rect ? rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2 : false
        index = overIndex + (below ? 1 : 0)
      }
    }
    const plan = planMove(cards.data, activeId, columnId, index)
    if (!plan) return
    move.mutate({ cardId: activeId, columnId: plan.columnId, position: plan.position })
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
  const nameOf = (id: string | null) => (id ? (memberNames.get(id) ?? 'Former member') : null)
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 title={board.name} className="min-w-0 max-w-full truncate font-sign text-3xl font-bold uppercase tracking-wide">
          {board.name}
        </h1>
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
      <ErrorBanner error={rename.error ?? publish.error ?? columns.error ?? cards.error ?? move.error} />
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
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
          {columns.data?.map((column) => (
            <ColumnView
              key={column.id}
              boardId={board.id}
              column={column}
              cards={cardsInColumn(cards.data ?? [], column.id)}
              role={role}
              memberNames={memberNames}
              onOpenCard={(cardId) => setSearchParams({ card: cardId })}
            />
          ))}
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
        </div>
        </div>
        <DragOverlay>
          {activeCard ? (
            <div data-testid="drag-overlay" className="rotate-2 shadow-xl motion-reduce:rotate-0">
              <CardFace title={activeCard.title} assigneeName={nameOf(activeCard.assignee_id)} />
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
    </>
  )
}
