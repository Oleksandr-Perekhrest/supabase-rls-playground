import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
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
import { ActivityFeed } from './ActivityFeed'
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
    <main className="space-y-4 p-6">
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
  const [menuOpen, setMenuOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [name, setName] = useState(board.name)
  const [addingColumn, setAddingColumn] = useState(false)
  const [columnName, setColumnName] = useState('')

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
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

  function onDragEnd(e: DragEndEvent) {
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

  return (
    <>
      <div className="flex items-center gap-4">
        <Link className="text-sm text-blue-700 hover:underline" to={`/teams/${board.team_id}`}>
          Back to team
        </Link>
        <h1 className="text-2xl font-semibold">{board.name}</h1>
        {board.is_public && (
          <>
            <span className="rounded bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">Public</span>
            <label className="flex items-center gap-2 text-sm">
              Public link
              <input
                readOnly
                value={publicBoardLink(board.id)}
                onFocus={(e) => e.currentTarget.select()}
                className="w-80 rounded border border-gray-300 px-2 py-1 text-xs"
              />
            </label>
          </>
        )}
        {(showAction(role, 'board.rename') || showAction(role, 'board.delete') || showAction(role, 'board.publish')) && (
          <div className="relative">
            <button
              type="button"
              aria-label="Board menu"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="rounded border border-gray-300 px-2 py-1 text-sm"
              onClick={() => setMenuOpen((o) => !o)}
            >
              ...
            </button>
            {menuOpen && (
              <div role="menu" className="absolute left-0 z-30 mt-1 w-44 rounded border border-gray-200 bg-white shadow">
                {showAction(role, 'board.rename') && (
                  <button
                    type="button"
                    role="menuitem"
                    className="block w-full px-3 py-2 text-left text-sm hover:bg-gray-100"
                    onClick={() => {
                      setName(board.name)
                      rename.reset()
                      setRenaming(true)
                      setMenuOpen(false)
                    }}
                  >
                    Rename board
                  </button>
                )}
                {showAction(role, 'board.publish') && (
                  <button
                    type="button"
                    role="menuitem"
                    className="block w-full px-3 py-2 text-left text-sm hover:bg-gray-100"
                    onClick={() => {
                      publish.reset()
                      publish.mutate(!board.is_public)
                      setMenuOpen(false)
                    }}
                  >
                    {board.is_public ? 'Make board private' : 'Make board public'}
                  </button>
                )}
                {showAction(role, 'board.delete') && (
                  <button
                    type="button"
                    role="menuitem"
                    className="block w-full px-3 py-2 text-left text-sm text-red-700 hover:bg-gray-100"
                    onClick={() => {
                      remove.reset()
                      setConfirmDelete(true)
                      setMenuOpen(false)
                    }}
                  >
                    Delete board
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {renaming && (
        <form onSubmit={(e) => submit(e, () => rename.mutate(name.trim()))} className="flex items-end gap-2">
          <label className="block text-sm">
            Board name
            <input
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 block rounded border border-gray-300 px-2 py-1"
            />
          </label>
          <button type="submit" disabled={rename.isPending} className="rounded bg-gray-900 px-3 py-1.5 text-sm text-white">
            Save
          </button>
          <button type="button" className="rounded border px-3 py-1.5 text-sm" onClick={() => setRenaming(false)}>
            Cancel
          </button>
        </form>
      )}
      {confirmDelete && (
        <div role="dialog" aria-label="Delete board" className="space-y-3 rounded border border-gray-300 bg-white p-4 shadow">
          <p className="text-sm">Delete "{board.name}" with all its columns and cards? This cannot be undone.</p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={remove.isPending}
              className="rounded bg-red-700 px-3 py-1.5 text-sm text-white"
              onClick={() => remove.mutate()}
            >
              Delete board
            </button>
            <button type="button" className="rounded border px-3 py-1.5 text-sm" onClick={() => setConfirmDelete(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <ErrorBanner error={rename.error ?? remove.error ?? publish.error ?? columns.error ?? cards.error ?? move.error} />
      <div className="flex items-start gap-4">
      <DndContext sensors={sensors} collisionDetection={collision} onDragEnd={onDragEnd}>
        <div className="flex min-w-0 flex-1 items-start gap-4 overflow-x-auto pb-4">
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
                onSubmit={(e) => submit(e, () => addColumn.mutate(columnName.trim()))}
                className="w-72 shrink-0 space-y-2 rounded border border-gray-200 p-3"
              >
                <label className="block text-sm">
                  Column name
                  <input
                    required
                    autoFocus
                    value={columnName}
                    onChange={(e) => setColumnName(e.target.value)}
                    className="mt-1 block w-full rounded border border-gray-300 px-2 py-1"
                  />
                </label>
                <ErrorBanner error={addColumn.error} />
                <div className="flex gap-2">
                  <button type="submit" disabled={addColumn.isPending} className="rounded bg-gray-900 px-3 py-1 text-sm text-white">
                    Add
                  </button>
                  <button type="button" className="rounded border px-3 py-1 text-sm" onClick={() => setAddingColumn(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                className="w-72 shrink-0 rounded border border-dashed border-gray-300 px-3 py-2 text-left text-sm text-gray-600"
                onClick={() => {
                  addColumn.reset()
                  setAddingColumn(true)
                }}
              >
                Add column
              </button>
            ))}
        </div>
      </DndContext>
      <ActivityFeed boardId={board.id} teamId={board.team_id} />
      </div>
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
