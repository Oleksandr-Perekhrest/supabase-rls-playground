import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { Card } from './api'

export function CardTile({ card, disabled, onOpen }: { card: Card; disabled: boolean; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    data: { type: 'card', columnId: card.column_id },
    disabled,
  })
  return (
    <li>
      <button
        type="button"
        ref={setNodeRef}
        data-testid="card"
        {...attributes}
        {...listeners}
        onClick={onOpen}
        style={{ transform: CSS.Translate.toString(transform), transition, zIndex: isDragging ? 20 : undefined }}
        className={`relative block w-full rounded border border-gray-200 bg-white px-3 py-2 text-left text-sm shadow-sm ${
          isDragging ? 'opacity-80 shadow-lg' : ''
        }`}
      >
        {card.title}
      </button>
    </li>
  )
}
