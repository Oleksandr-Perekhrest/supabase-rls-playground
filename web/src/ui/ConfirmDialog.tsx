import type { ReactNode, RefObject } from 'react'
import { ErrorBanner } from '../components/ErrorBanner'
import { Modal } from './Modal'
import { buttonClass } from './styles'

type Props = {
  label: string
  message: ReactNode
  confirmLabel: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
  pending?: boolean
  error?: unknown
  returnFocusRef?: RefObject<HTMLElement | null>
}

export function ConfirmDialog({ label, message, confirmLabel, cancelLabel = 'Cancel', onConfirm, onCancel, pending, error, returnFocusRef }: Props) {
  return (
    <Modal label={label} open onClose={onCancel} returnFocusRef={returnFocusRef}>
      <div className="flex flex-col gap-4 p-5">
        <div className="font-body text-base">{message}</div>
        <ErrorBanner error={error} />
        <div className="flex items-center gap-2">
          <button type="button" className={buttonClass('danger')} onClick={onConfirm} disabled={pending}>
            {confirmLabel}
          </button>
          <span className="flex-1" aria-hidden="true" />
          <button type="button" data-autofocus className={buttonClass('secondary')} onClick={onCancel}>
            {cancelLabel}
          </button>
        </div>
      </div>
    </Modal>
  )
}
