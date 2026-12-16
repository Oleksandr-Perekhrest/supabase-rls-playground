import { HEARTBEAT_MS, type LiveKind, type LiveMessage, type LiveTarget } from './protocol'

export type ActionDeps = {
  send: (m: Omit<LiveMessage, 'v' | 'actor'>) => void
  newId: () => string
  isVisible: () => boolean
}

function sameTarget(a: LiveTarget, b: LiveTarget): boolean {
  return a.cardId === b.cardId && a.columnId === b.columnId && a.title === b.title
}

export function createLiveAction(deps: ActionDeps, kind: LiveKind, opts: { idleMs?: number } = {}) {
  let sid: string | null = null
  let target: LiveTarget | null = null
  let beat: ReturnType<typeof setInterval> | null = null
  let idle: ReturnType<typeof setTimeout> | null = null

  function clearTimers() {
    if (beat !== null) clearInterval(beat)
    if (idle !== null) clearTimeout(idle)
    beat = null
    idle = null
  }

  function armIdle() {
    if (opts.idleMs === undefined) return
    if (idle !== null) clearTimeout(idle)
    idle = setTimeout(end, opts.idleMs)
  }

  function end() {
    if (sid === null || target === null) return
    const done = sid
    sid = null
    clearTimers()
    deps.send({ sid: done, phase: 'end', kind, target })
  }

  function start(next: LiveTarget) {
    if (sid !== null && target !== null && sameTarget(target, next)) return
    end()
    sid = deps.newId()
    target = next
    deps.send({ sid, phase: 'start', kind, target: next })
    beat = setInterval(() => {
      if (sid !== null && target !== null && deps.isVisible()) {
        deps.send({ sid, phase: 'beat', kind, target })
      }
    }, HEARTBEAT_MS)
    armIdle()
  }

  return {
    start,
    touch() {
      if (sid === null) {
        if (target !== null) start(target)
        return
      }
      armIdle()
    },
    end,
    dispose: end,
    get active() {
      return sid !== null
    },
  }
}
