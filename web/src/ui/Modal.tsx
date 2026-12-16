import { useEffect, useRef, type ReactNode, type RefObject } from 'react'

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
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
const VARIANTS = {
  center: 'm-auto w-full max-w-lg starting:open:translate-y-2',
  sheet: 'm-0 ml-auto h-dvh max-h-none w-full max-w-[380px] starting:open:translate-x-4',
}

export function Modal({ label, open, onClose, children, variant = 'center', className, returnFocusRef }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const onCloseRef = useRef(onClose)
  const returnRef = useRef(returnFocusRef)
  useEffect(() => {
    onCloseRef.current = onClose
    returnRef.current = returnFocusRef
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
    const onClick = (e: MouseEvent) => {
      if (e.target !== e.currentTarget) return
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
    el.addEventListener('cancel', onCancel)
    el.addEventListener('close', onNativeClose)
    el.addEventListener('click', onClick)
    if (!el.open) el.showModal()
    // Only this dialog's own target: a nested dialog's data-autofocus belongs to the nested one.
    Array.from(el.querySelectorAll<HTMLElement>('[data-autofocus]'))
      .find((n) => n.closest('dialog') === el)
      ?.focus()

    return () => {
      el.removeEventListener('keydown', onKeyDown)
      el.removeEventListener('cancel', onCancel)
      el.removeEventListener('close', onNativeClose)
      el.removeEventListener('click', onClick)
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
