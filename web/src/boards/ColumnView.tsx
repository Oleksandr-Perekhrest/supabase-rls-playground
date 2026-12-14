import { useState, type FormEvent } from 'react'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ErrorBanner } from '../components/ErrorBanner'
import { useShowAction } from '../demo/prefs'
import type { Role } from '../lib/types'
import { createCard, deleteColumn, renameColumn, type Card, type Column } from './api'
import { CardTile } from './CardTile'

type Props = {
  boardId: string
  column: Column
  cards: Card[]
  role: Role | null
  memberNames: Map<string, string>
  onOpenCard: (cardId: string) => void
}

export function ColumnView({ boardId, column, cards, role, memberNames, onOpenCard }: Props) {
  const qc = useQueryClient()
  const showAction = useShowAction()
  const { setNodeRef } = useDroppable({ id: column.id, data: { type: 'column' } })
  const [menuOpen, setMenuOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(column.name)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')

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
    onSuccess: refresh,
  })
  const add = useMutation({
    mutationFn: (t: string) => createCard(boardId, column.id, t),
    meta: { action: 'card.create', boardId },
    onSuccess: async () => {
      await refresh()
      setTitle('')
      setAdding(false)
    },
  })

  const canEdit = showAction(role, 'card.move')
  const canRenameColumn = showAction(role, 'column.edit')
  const canDeleteColumn = showAction(role, 'column.delete')

  function onRename(e: FormEvent) {
    e.preventDefault()
    rename.mutate(name.trim())
  }
  function onAdd(e: FormEvent) {
    e.preventDefault()
    add.mutate(title.trim())
  }

  return (
    <section
      ref={setNodeRef}
      role="region"
      aria-label={column.name}
      className="flex min-h-40 w-72 shrink-0 flex-col gap-2 rounded bg-gray-100 p-3"
    >
      <div className="flex items-center justify-between">
        {renaming ? (
          <form onSubmit={onRename} className="flex gap-1">
            <input
              aria-label="Column name"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-32 rounded border border-gray-300 px-1 text-sm"
            />
            <button type="submit" className="rounded bg-gray-900 px-2 text-xs text-white">Save</button>
            <button type="button" className="text-xs" onClick={() => setRenaming(false)}>Cancel</button>
          </form>
        ) : (
          <h2 className="text-sm font-semibold">{column.name}</h2>
        )}
        {(canRenameColumn || canDeleteColumn) && (
          <div className="relative">
            <button
              type="button"
              aria-label="Column menu"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="rounded px-2 text-sm hover:bg-gray-200"
              onClick={() => setMenuOpen((o) => !o)}
            >
              ...
            </button>
            {menuOpen && (
              <div role="menu" className="absolute right-0 z-30 mt-1 w-40 rounded border border-gray-200 bg-white shadow">
                {canRenameColumn && (
                  <button
                    type="button"
                    role="menuitem"
                    className="block w-full px-3 py-2 text-left text-sm hover:bg-gray-100"
                    onClick={() => {
                      setName(column.name)
                      rename.reset()
                      setRenaming(true)
                      setMenuOpen(false)
                    }}
                  >
                    Rename column
                  </button>
                )}
                {canDeleteColumn && (
                  <button
                    type="button"
                    role="menuitem"
                    className="block w-full px-3 py-2 text-left text-sm text-red-700 hover:bg-gray-100"
                    onClick={() => {
                      remove.reset()
                      setMenuOpen(false)
                      setConfirmDelete(true)
                    }}
                  >
                    Delete column
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {confirmDelete && (
        <div role="dialog" aria-label="Delete column" className="space-y-2 rounded border border-gray-300 bg-white p-3 shadow">
          <p className="text-sm">
            Delete "{column.name}" with all its cards and their comments? This cannot be undone.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={remove.isPending}
              className="rounded bg-red-700 px-3 py-1 text-sm text-white"
              onClick={() => remove.mutate()}
            >
              Delete column
            </button>
            <button type="button" className="rounded border px-3 py-1 text-sm" onClick={() => setConfirmDelete(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <ErrorBanner error={rename.error ?? remove.error ?? add.error} />
      <SortableContext items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
        <ul className="flex flex-1 flex-col gap-2">
          {cards.map((card) => (
            <CardTile
              key={card.id}
              card={card}
              disabled={!canEdit}
              assigneeName={card.assignee_id ? (memberNames.get(card.assignee_id) ?? 'Former member') : null}
              onOpen={() => onOpenCard(card.id)} />
          ))}
        </ul>
      </SortableContext>
      {showAction(role, 'card.create') &&
        (adding ? (
          <form onSubmit={onAdd} className="space-y-2">
            <input
              aria-label="Card title"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="block w-full rounded border border-gray-300 px-2 py-1 text-sm"
            />
            <div className="flex gap-2">
              <button type="submit" disabled={add.isPending} className="rounded bg-gray-900 px-3 py-1 text-sm text-white">
                Add
              </button>
              <button type="button" className="rounded border px-3 py-1 text-sm" onClick={() => setAdding(false)}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            className="rounded px-2 py-1 text-left text-sm text-gray-600 hover:bg-gray-200"
            onClick={() => {
              add.reset()
              setAdding(true)
            }}
          >
            Add card
          </button>
        ))}
    </section>
  )
}
