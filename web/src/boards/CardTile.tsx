import { useRef } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { Card } from './api'
import type { CardChange } from '../live/changes'
import { LiveTag } from '../live/LiveTag'
import { useFlip } from '../live/useResultMotion'
import { cardTag } from '../live/signals'
import { useLiveMe, useLiveSignals } from '../live/store'
import { CardFace } from './CardFace'

export function CardTile({
  boardId,
  card,
  disabled,
  assigneeName,
  motion,
  onOpen,
}: {
  boardId: string
  card: Card
  disabled: boolean
  assigneeName: string | null
  motion?: CardChange['kind']
  onOpen: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    data: { type: 'card', columnId: card.column_id },
    disabled,
  })
  const liRef = useRef<HTMLLIElement>(null)
  useFlip(liRef, card.id, motion === 'moved', true)
  const me = useLiveMe()
  const tag = cardTag(useLiveSignals(boardId), card.id, me)
  return (
    <li ref={liRef} className={motion && motion !== 'moved' ? `motion-${motion}` : undefined}>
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
          <CardFace
            title={card.title}
            assigneeName={assigneeName}
            commentCount={card.comment_count}
            live={tag ? (tag.denied ? 'denied' : 'live') : undefined}
          />
        </span>
      </button>
      {tag && <LiveTag tag={tag} />}
    </li>
  )
}
