import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Card, Column } from '../boards/moves'
import { useMediaQuery } from '../shell/useMediaQuery'
import { remoteChanges, remoteColumnChanges, type CardChange, type ColumnChange } from './changes'

// How long an id counts as "mine" after this tab acted on it.
const OWN_MS = 5000
// Result animations run at most 300 ms; the class stays a little longer so it never cuts one short.
const CLEAR_MS = 350

const own = new Map<string, number>()
const gone = new Map<string, Card | Column>()

/** Remembers an id this tab just changed, so the echo of that change does not animate here. */
export function markOwn(boardId: string, id: string): void {
  own.set(`${boardId}:${id}`, Date.now() + OWN_MS)
}

function ownIds(boardId: string): Set<string> {
  const now = Date.now()
  const out = new Set<string>()
  for (const [key, until] of own) {
    if (until <= now) own.delete(key)
    else if (key.startsWith(`${boardId}:`)) out.add(key.slice(boardId.length + 1))
  }
  return out
}

/** The last known row of a card or column that was just deleted remotely, for its fade-out. */
export function goneItem<T extends Card | Column>(id: string): T | undefined {
  return gone.get(id) as T | undefined
}

const EMPTY: ReadonlyMap<string, never> = new Map<string, never>()

function useMotion<T extends { id: string }, K extends string>(
  boardId: string,
  items: T[] | undefined,
  diff: (prev: T[], next: T[], own: ReadonlySet<string>) => { id: string; kind: K }[],
): ReadonlyMap<string, K> {
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)')
  // The board the previous snapshot belongs to: another board is a first load, never a diff.
  const prev = useRef<{ boardId: string; items: T[] } | undefined>(undefined)
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  const [active, setActive] = useState<ReadonlyMap<string, K>>(EMPTY)

  useEffect(() => {
    if (!items) return
    const last = prev.current
    prev.current = { boardId, items }
    const before = last?.boardId === boardId ? last.items : undefined
    if (!before || reduce) return
    const changes = diff(before, items, ownIds(boardId))
    if (changes.length === 0) return
    for (const c of changes) {
      const row = before.find((i) => i.id === c.id)
      if (row && c.kind === ('deleted' as K)) gone.set(c.id, row as unknown as Card)
    }
    setActive((m) => new Map([...m, ...changes.map((c) => [c.id, c.kind] as const)]))
    const ids = changes.map((c) => c.id)
    const timer = setTimeout(() => {
      timers.current.delete(timer)
      for (const id of ids) gone.delete(id)
      setActive((m) => {
        const next = new Map(m)
        for (const id of ids) next.delete(id)
        return next
      })
    }, CLEAR_MS)
    timers.current.add(timer)
  }, [items, boardId, reduce, diff])

  useEffect(() => {
    const set = timers.current
    return () => {
      for (const t of set) clearTimeout(t)
      set.clear()
    }
  }, [])

  return reduce ? EMPTY : active
}

// remoteChanges treats an empty `prev` as the first load. useMotion only diffs after a load,
// so here an empty `prev` is a board that really was empty: everything new is created.
function cardDiff(prev: Card[], next: Card[], own: ReadonlySet<string>): CardChange[] {
  if (prev.length > 0) return remoteChanges(prev, next, own)
  return next.filter((c) => !own.has(c.id)).map((c) => ({ id: c.id, kind: 'created' as const }))
}

/** Cards that others just moved, created, retitled or deleted, for CLEAR_MS each. */
export function useCardMotion(boardId: string, cards: Card[] | undefined): ReadonlyMap<string, CardChange['kind']> {
  return useMotion(boardId, cards, cardDiff)
}

/** Columns that others just moved or deleted. */
export function useColumnMotion(boardId: string, columns: Column[] | undefined): ReadonlyMap<string, ColumnChange['kind']> {
  return useMotion(boardId, columns, remoteColumnChanges)
}

// Where each element sat, by id, kept across remounts (a card that changes column is a new
// element). `px`/`py` is the spot before the latest change, `at` when that change was seen.
type Spot = { x: number; y: number; px: number; py: number; at: number }
const spots = new Map<string, Spot>()
const FLIP_MS = 250
// The move is flagged one commit after the cache change that caused it.
const FLIP_WINDOW_MS = 1000

/** A fixed-position, inert copy of `el` at `from`, so the slide is not clipped by scroll containers. */
function floatingCopy(el: HTMLElement, box: DOMRect, from: { x: number; y: number }): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement
  // Keep the copy out of tests and the accessibility tree.
  for (const n of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) {
    n.removeAttribute('data-testid')
    n.removeAttribute('id')
    n.removeAttribute('tabindex')
    n.removeAttribute('aria-describedby')
  }
  copy.setAttribute('aria-hidden', 'true')
  copy.setAttribute('inert', '')
  Object.assign(copy.style, {
    position: 'fixed',
    left: `${from.x}px`,
    top: `${from.y}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    margin: '0',
    pointerEvents: 'none',
    zIndex: '50',
  })
  return copy
}

/**
 * FLIP: every commit records the element's spot. When `moved` turns on (someone else moved
 * it), it slides from its previous spot to the current one. Nothing runs under reduced
 * motion, and never for own moves because `moved` is not set for them.
 * `floating`: slide a fixed-position copy and hide the real element meanwhile, for elements
 * inside a scroll container (a cross-column card would be clipped by the target column).
 */
export function useFlip(ref: RefObject<HTMLElement | null>, id: string, moved: boolean, floating = false): void {
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)')
  const ran = useRef(false)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (!moved) ran.current = false
    else if (ran.current) return // mid-slide: the box includes the transform
    const box = el.getBoundingClientRect()
    const spot = spots.get(id)
    if (!spot) {
      spots.set(id, { x: box.left, y: box.top, px: box.left, py: box.top, at: 0 })
      return
    }
    if (moved && !reduce && typeof el.animate === 'function' && Date.now() - spot.at < FLIP_WINDOW_MS) {
      const dx = spot.px - box.left
      const dy = spot.py - box.top
      if (dx !== 0 || dy !== 0) {
        ran.current = true
        const frames = [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }]
        const opts = { duration: FLIP_MS, easing: 'ease-out' }
        const settle = () => {
          if (!el.isConnected) return
          const r = el.getBoundingClientRect()
          spots.set(id, { x: r.left, y: r.top, px: r.left, py: r.top, at: 0 })
        }
        if (floating) {
          const copy = floatingCopy(el, box, { x: spot.px, y: spot.py })
          // The copy travels from its old spot to the new one: translate by the full distance.
          document.body.appendChild(copy)
          el.style.visibility = 'hidden'
          const anim = copy.animate(
            [{ transform: 'none' }, { transform: `translate(${-dx}px, ${-dy}px)` }],
            { ...opts, fill: 'forwards' },
          )
          let finished = false
          const done = () => {
            if (finished) return
            finished = true
            stop.current = null
            copy.remove()
            el.style.visibility = ''
            settle()
          }
          stop.current = () => {
            anim.cancel()
            done()
          }
          anim.onfinish = done
          anim.oncancel = done
        } else {
          el.animate(frames, opts).onfinish = settle
        }
        return
      }
    }
    if (spot.x !== box.left || spot.y !== box.top) {
      spots.set(id, { x: box.left, y: box.top, px: spot.x, py: spot.y, at: Date.now() })
    }
  })
}
