import type { ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { useBoard, useCards, useColumns, type Board, type Card } from '../boards/api'
import { cardsInColumn } from '../boards/moves'
import { useComments } from '../cards/api'
import { ErrorBanner } from '../components/ErrorBanner'
import { usePublicProfiles, type PublicProfile } from './api'

function isHttps(url: string | null | undefined): url is string {
  if (!url) return false
  try {
    return new URL(url).protocol === 'https:'
  } catch {
    return false
  }
}

function PersonName({ profile }: { profile: PublicProfile | undefined }) {
  return (
    <span className="inline-flex items-center gap-1">
      {isHttps(profile?.avatarUrl) && (
        <img
          src={profile.avatarUrl}
          alt=""
          width={20}
          height={20}
          className="rounded-full"
          referrerPolicy="no-referrer"
          loading="lazy"
        />
      )}
      {profile?.name ?? 'Unknown'}
    </span>
  )
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function PublicBoardPage() {
  const { boardId = '' } = useParams()
  const validId = UUID_RE.test(boardId)
  const board = useBoard(validId ? boardId : null)
  const { user } = useAuth()
  // useBoard returns any board RLS lets the caller read, so a signed-in member also gets private ones.
  const isPublic = board.data?.is_public === true
  const notPublic = !validId || (board.data !== undefined && !isPublic)
  return (
    <main className="space-y-4 p-6">
      {isPublic && (
        <p className="rounded bg-blue-50 px-3 py-2 text-sm text-blue-900">
          Public board — read-only view. Anyone with this link can see it.
        </p>
      )}
      <ErrorBanner error={board.error} />
      {notPublic && <p>This board is not public, or it does not exist.</p>}
      {isPublic && board.data && <PublicBoardView board={board.data} />}
      {!user && (
        <footer className="text-sm">
          <Link className="text-blue-700 hover:underline" to="/">
            Try the demo
          </Link>
        </footer>
      )}
    </main>
  )
}

function PublicBoardView({ board }: { board: Board }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const columns = useColumns(board.id)
  const cards = useCards(board.id)
  const openCardId = searchParams.get('card')
  const assigneeIds = (cards.data ?? []).flatMap((c) => (c.assignee_id ? [c.assignee_id] : []))
  const names = usePublicProfiles(assigneeIds)
  const openCard = cards.data?.find((c) => c.id === openCardId)
  return (
    <>
      <h1 className="text-2xl font-semibold">{board.name}</h1>
      <ErrorBanner error={columns.error ?? cards.error ?? names.error} />
      <div className="flex items-start gap-4 overflow-x-auto pb-4">
        {columns.data?.map((column) => (
          <section
            key={column.id}
            role="region"
            aria-label={column.name}
            className="w-72 shrink-0 space-y-2 rounded border border-gray-200 bg-gray-50 p-3"
          >
            <h2 className="text-sm font-semibold">{column.name}</h2>
            <ul className="space-y-2">
              {cardsInColumn(cards.data ?? [], column.id).map((card) => (
                <li key={card.id}>
                  <button
                    type="button"
                    data-testid="card"
                    onClick={() => setSearchParams({ card: card.id })}
                    className="block w-full rounded border border-gray-200 bg-white px-3 py-2 text-left text-sm shadow-sm"
                  >
                    {card.title}
                    {card.assignee_id && (
                      <span className="mt-1 block text-xs text-gray-500">
                        <PersonName profile={names.data?.get(card.assignee_id)} />
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {openCardId && cards.data && (
        <PublicCardDialog
          key={openCardId}
          card={openCard}
          assignee={openCard?.assignee_id ? <PersonName profile={names.data?.get(openCard.assignee_id)} /> : null}
          onClose={() => setSearchParams({}, { replace: true })}
        />
      )}
    </>
  )
}

function PublicCardDialog({ card, assignee, onClose }: { card: Card | undefined; assignee: ReactNode; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/40 p-6"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={card?.title ?? 'Card not found'}
        className="w-full max-w-xl space-y-4 rounded bg-white p-5 shadow-lg"
      >
        {card ? (
          <>
            <h2 className="text-lg font-semibold">{card.title}</h2>
            <p className="whitespace-pre-wrap text-sm">{card.description}</p>
            <p className="text-sm">Assignee: {assignee ?? 'Unassigned'}</p>
            <PublicComments cardId={card.id} />
          </>
        ) : (
          <p className="text-sm">This card does not exist, or it is not public.</p>
        )}
        <button type="button" className="rounded border px-3 py-1.5 text-sm" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}

function PublicComments({ cardId }: { cardId: string }) {
  const comments = useComments(cardId)
  const names = usePublicProfiles((comments.data ?? []).map((c) => c.author_id))
  return (
    <section role="region" aria-label="Comments" className="space-y-3">
      <h3 className="text-sm font-semibold">Comments</h3>
      <ErrorBanner error={comments.error ?? names.error} />
      <ul className="space-y-2">
        {comments.data?.map((c) => (
          <li key={c.id} className="rounded border border-gray-200 p-2 text-sm">
            <div className="text-xs text-gray-500"><PersonName profile={names.data?.get(c.author_id)} /></div>
            <p className="whitespace-pre-wrap">{c.body}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
