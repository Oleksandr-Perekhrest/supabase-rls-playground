import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { Card } from './api'
import { CardFace } from './CardFace'

export function CardTile({
  card,
  disabled,
  assigneeName,
  onOpen,
}: {
  card: Card
  disabled: boolean
  assigneeName: string | null
  onOpen: () => void
}) {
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
        style={{ transform: CSS.Translate.toString(transform), transition }}
        className={`relative block w-full min-w-0 rounded-none text-left ${
          isDragging ? 'outline-dashed outline-2 outline-line' : ''
        }`}
      >
        <span className={`block ${isDragging ? 'opacity-0' : ''}`}>
          <CardFace title={card.title} assigneeName={assigneeName} />
        </span>
      </button>
    </li>
  )
}
