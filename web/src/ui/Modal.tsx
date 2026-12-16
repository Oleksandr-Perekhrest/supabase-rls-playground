import { useEffect, useRef, type ReactNode } from 'react'

type ModalProps = {
  label: string
  open: boolean
  onClose: () => void
  children: ReactNode
  variant?: 'center' | 'sheet'
  className?: string
}

const BASE =
  'bg-surface text-ink border border-line rounded-none p-0 backdrop:bg-black/60 ' +
  'transition-[opacity,translate] duration-150 starting:open:opacity-0'
const VARIANTS = {
  center: 'm-auto w-full max-w-lg starting:open:translate-y-2',
  sheet: 'm-0 ml-auto h-dvh max-h-none w-full max-w-[380px] starting:open:translate-x-4',
}

export function Modal({ label, open, onClose, children, variant = 'center', className }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    const el = ref.current
    if (!el || !open) return
    const previous = document.activeElement as HTMLElement | null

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
    el.addEventListener('cancel', onCancel)
    el.addEventListener('close', onNativeClose)
    el.addEventListener('click', onClick)
    if (!el.open) el.showModal()
    el.querySelector<HTMLElement>('[data-autofocus]')?.focus()

    return () => {
      el.removeEventListener('cancel', onCancel)
      el.removeEventListener('close', onNativeClose)
      el.removeEventListener('click', onClick)
      if (el.open) el.close()
      if (previous && previous.isConnected) previous.focus()
    }
  }, [open])

  return (
    <dialog ref={ref} aria-label={label} className={`${BASE} ${VARIANTS[variant]} ${className ?? ''}`}>
      {children}
    </dialog>
  )
}
