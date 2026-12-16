import { useEffect, useMemo, useRef } from 'react'
import { createLiveAction } from './action'
import { useLiveSend } from './BoardLiveProvider'
import type { LiveKind, LiveTarget } from './protocol'

type Action = ReturnType<typeof createLiveAction>

export function useLiveAction(
  kind: LiveKind,
  opts: { idleMs?: number } = {},
): { start(t: LiveTarget): void; touch(): void; end(): void } {
  const send = useLiveSend()
  const sendRef = useRef(send)
  const actionRef = useRef<Action | null>(null)
  const idleMs = opts.idleMs

  useEffect(() => {
    sendRef.current = send
  }, [send])

  useEffect(() => {
    const action = createLiveAction(
      {
        send: (m) => sendRef.current(m),
        newId: () => crypto.randomUUID(),
        isVisible: () => document.visibilityState === 'visible',
      },
      kind,
      { idleMs },
    )
    actionRef.current = action
    // Best effort: a reload or closed tab clears the signal at once instead of after EXPIRE_MS.
    const onHide = () => action.end()
    window.addEventListener('pagehide', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
      // Null first: a late start() or touch() after unmount must not re-arm the disposed action.
      actionRef.current = null
      action.dispose()
    }
  }, [kind, idleMs])

  return useMemo(
    () => ({
      start: (t: LiveTarget) => actionRef.current?.start(t),
      touch: () => actionRef.current?.touch(),
      end: () => actionRef.current?.end(),
    }),
    [],
  )
}
