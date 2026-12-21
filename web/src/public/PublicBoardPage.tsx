import type { ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { useBoard, useCards, useColumns, type Board, type Card } from '../boards/api'
import { cardsInColumn } from '../boards/moves'
import { useComments } from '../cards/api'
import { ErrorBanner } from '../components/ErrorBanner'
import { BoardLiveProvider } from '../live/BoardLiveProvider'
import { LiveSkeleton } from '../live/LiveSkeleton'
import { LiveTag } from '../live/LiveTag'
import { PresenceRow } from '../live/PresenceRow'
import { addingCards, addingColumns, cardTag, columnTag } from '../live/signals'
import { useLiveMe, useLiveSignals } from '../live/store'
import { Modal } from '../ui/Modal'
import { CardFace } from '../boards/CardFace'
import { buttonClass, signLabelClass } from '../ui/styles'
import { PublicSignBar } from './PublicSignBar'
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
    <div className="flex min-h-dvh flex-col bg-ground text-ink">
    <PublicSignBar />
    <main className="flex-1 space-y-4 p-6">
      {isPublic && (
        <p className="border border-l-4 border-line border-l-live bg-surface px-3 py-2 font-body text-sm">
          Public board — read-only view. Anyone with this link can see it.{!user && ' RLS for the anon role lets you read only.'}
        </p>
      )}
      <ErrorBanner error={board.error} />
      {notPublic && <p className="font-body">This board is not public, or it does not exist.</p>}
      {isPublic && board.data && <PublicBoardView board={board.data} />}
      {!user && (
        <footer className="font-body text-sm">
          <Link className="text-accent-ink underline underline-offset-2" to="/">
            Back to the landing page
          </Link>
        </footer>
      )}
    </main>
    </div>
  )
}

function PublicBoardView({ board }: { board: Board }) {
  return (
    <BoardLiveProvider boardId={board.id} receiveOnly>
      <PublicBoardContent board={board} />
    </BoardLiveProvider>
  )
}

function PublicBoardContent({ board }: { board: Board }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const columns = useColumns(board.id)
  const cards = useCards(board.id)
  const openCardId = searchParams.get('card')
  const assigneeIds = (cards.data ?? []).flatMap((c) => (c.assignee_id ? [c.assignee_id] : []))
  const names = usePublicProfiles(assigneeIds)
  const openCard = cards.data?.find((c) => c.id === openCardId)
  const signals = useLiveSignals(board.id)
  const me = useLiveMe()
  const columnSkeletons = addingColumns(signals, me)
  return (
    <>
      <h1 title={board.name} className="truncate font-sign text-3xl font-bold uppercase tracking-wide">{board.name}</h1>
      <PresenceRow boardId={board.id} />
      <ErrorBanner error={columns.error ?? cards.error ?? names.error} />
      <div className="flex items-start gap-4 overflow-x-auto pb-4">
        {columns.data?.map((column) => (
          <section
            key={column.id}
            role="region"
            aria-label={column.name}
            className="flex w-[300px] shrink-0 flex-col bg-column"
          >
            <div className="flex items-center justify-between gap-2 bg-column-head px-2 py-1 text-column-head-ink">
              <div className="flex min-w-0 items-center gap-2 font-sign text-base font-bold uppercase tracking-wider">
                <h2 title={column.name} className="min-w-0 truncate">
                  {column.name}
                </h2>
                <span className="bg-accent px-1.5 text-sm font-semibold text-on-accent">
                  {cardsInColumn(cards.data ?? [], column.id).length}
                </span>
              </div>
            </div>
            <ColumnLiveTag tag={columnTag(signals, column.id, me)} />
            <ul className="flex flex-col gap-2 p-2">
              {cardsInColumn(cards.data ?? [], column.id).map((card) => {
                const tag = cardTag(signals, card.id, me)
                return (
                <li key={card.id}>
                  <button
                    type="button"
                    data-testid="card"
                    onClick={() => setSearchParams({ card: card.id })}
                    className="block w-full min-w-0 rounded-none text-left"
                  >
                    <CardFace
                      title={card.title}
                      commentCount={card.comment_count}
                      assigneeName={card.assignee_id ? 'assigned' : null}
                      avatar={
                        card.assignee_id ? (
                          <span className="text-xs text-muted">
                            <PersonName profile={names.data?.get(card.assignee_id)} />
                          </span>
                        ) : undefined
                      }
                    />
                  </button>
                  {tag && <LiveTag tag={tag} />}
                </li>
                )
              })}
              {addingCards(signals, column.id, me).map((label, i) => (
                <li key={`${label}-${i}`}>
                  <LiveSkeleton label={label} verb="adding a card" />
                </li>
              ))}
            </ul>
          </section>
        ))}
        {columnSkeletons.map((label, i) => (
          <LiveSkeleton key={`${label}-${i}`} label={label} verb="adding a column" column />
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

function ColumnLiveTag({ tag }: { tag: ReturnType<typeof columnTag> }) {
  return tag ? <LiveTag tag={tag} /> : null
}

function PublicCardDialog({ card, assignee, onClose }: { card: Card | undefined; assignee: ReactNode; onClose: () => void }) {
  return (
    <Modal label={card?.title ?? 'Card not found'} open onClose={onClose} className="max-w-xl overflow-y-auto">
      <div className="space-y-4 p-5">
        {card ? (
          <>
            <h2 className="font-sign text-xl font-semibold text-ink">{card.title}</h2>
            <p className="whitespace-pre-wrap font-body text-sm">{card.description}</p>
            <p className="font-body text-sm">Assignee: {assignee ?? 'Unassigned'}</p>
            <PublicComments cardId={card.id} />
          </>
        ) : (
          <p className="font-body text-sm">This card does not exist, or it is not public.</p>
        )}
        <button type="button" className={buttonClass('secondary')} onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  )
}

function PublicComments({ cardId }: { cardId: string }) {
  const comments = useComments(cardId)
  const names = usePublicProfiles((comments.data ?? []).map((c) => c.author_id))
  return (
    <section role="region" aria-label="Comments" className="space-y-3">
      <h3 className={signLabelClass}>Comments</h3>
      <ErrorBanner error={comments.error ?? names.error} />
      <ul className="space-y-2">
        {comments.data?.map((c) => (
          <li key={c.id} className="border border-line p-2 font-body text-sm">
            <div className="font-sign text-xs font-semibold uppercase tracking-wider text-muted"><PersonName profile={names.data?.get(c.author_id)} /></div>
            <p className="whitespace-pre-wrap">{c.body}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
