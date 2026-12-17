import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'

type ModalProps = {
  label: string
  open: boolean
  onClose: () => void
  children: ReactNode
  variant?: 'center' | 'sheet'
  className?: string
  returnFocusRef?: RefObject<HTMLElement | null>
}

const BASE =
  'bg-surface text-ink border border-line rounded-none p-0 backdrop:bg-black/60 ' +
  'transition-[opacity,translate] duration-150 starting:open:opacity-0'
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'
const VARIANTS = {
  center: 'm-auto w-full max-w-lg starting:open:translate-y-2',
  sheet: 'm-0 ml-auto h-dvh max-h-none w-full max-w-[380px] starting:open:translate-x-4',
}

// Open modals, topmost last: Escape belongs to the topmost one only.
const stack: HTMLDialogElement[] = []

function isOutside(el: HTMLElement, e: MouseEvent): boolean {
  const r = el.getBoundingClientRect()
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
}

export function Modal({ label, open, onClose, children, variant = 'center', className, returnFocusRef }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const onCloseRef = useRef(onClose)
  const returnRef = useRef(returnFocusRef)
  useEffect(() => {
    onCloseRef.current = onClose
    returnRef.current = returnFocusRef
  })

  // A guarded close (unsaved-changes confirm) can close the native dialog yet leave this component
  // rendered with open. Reopen it once React has committed that decision, not from the close event.
  // Only after the effect below first showed it: that effect records the opener before showModal moves focus.
  const shown = useRef(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (open && shown.current && el?.isConnected && !el.open) el.showModal()
  })

  useEffect(() => {
    const el = ref.current
    if (!el || !open) return
    const previous = document.activeElement as HTMLElement | null
    const fallback = () => returnRef.current?.current

    const onCancel = (e: Event) => {
      if (e.target !== e.currentTarget) return
      e.preventDefault()
      onCloseRef.current()
    }
    const onNativeClose = (e: Event) => {
      if (e.target !== e.currentTarget) return
      // A close event queued by an effect cleanup (StrictMode re-run) can arrive after the dialog reopened.
      if (el.open) return
      onCloseRef.current()
    }
    // The dialog element itself can scroll (overflow-y-auto), so a drag that starts in a field and ends
    // on the backdrop also clicks the dialog. Close only for a press that began on the backdrop too.
    let downOnBackdrop = false
    const onPointerDown = (e: PointerEvent) => {
      downOnBackdrop = e.target === el && isOutside(el, e)
    }
    const onClick = (e: MouseEvent) => {
      const startedOnBackdrop = downOnBackdrop
      downOnBackdrop = false
      if (e.target !== e.currentTarget || !startedOnBackdrop || !isOutside(el, e)) return
      onCloseRef.current()
    }
    // Escape is ours, not the browser's. Chrome skips the cancel event on a repeated close request with no
    // user activation in between and closes the dialog outright, which bypassed the unsaved-changes guard.
    // Cancelling the keydown stops that close request; a menu inside handles its own Escape first (it
    // listens in the capture phase and marks the event handled).
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || stack[stack.length - 1] !== el) return
      e.preventDefault()
      onCloseRef.current()
    }
    // A native modal dialog lets Tab walk out to the browser chrome; wrap it inside instead.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.defaultPrevented) return
      const active = document.activeElement as HTMLElement | null
      if (active?.closest('dialog') !== el) return
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (n) => n.closest('dialog') === el && n.getClientRects().length > 0,
      )
      const first = items[0]
      const last = items[items.length - 1]
      if (!first || !last) return
      if (e.shiftKey && active === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }
    el.addEventListener('keydown', onKeyDown)
    document.addEventListener('keydown', onEscape)
    el.addEventListener('cancel', onCancel)
    el.addEventListener('close', onNativeClose)
    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('click', onClick)
    if (!el.open) el.showModal()
    shown.current = true
    stack.push(el)
    // Only this dialog's own target: a nested dialog's data-autofocus belongs to the nested one.
    Array.from(el.querySelectorAll<HTMLElement>('[data-autofocus]'))
      .find((n) => n.closest('dialog') === el)
      ?.focus()

    return () => {
      el.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('keydown', onEscape)
      stack.splice(stack.indexOf(el), 1)
      el.removeEventListener('cancel', onCancel)
      el.removeEventListener('close', onNativeClose)
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('click', onClick)
      shown.current = false
      if (el.open) el.close()
      // The opener can be gone (a closed menu item): fall back to the given element.
      const target = previous?.isConnected ? previous : fallback()
      target?.focus()
    }
  }, [open])

  return (
    <dialog ref={ref} aria-label={label} className={`${BASE} ${VARIANTS[variant]} ${className ?? ''}`}>
      {children}
    </dialog>
  )
}
