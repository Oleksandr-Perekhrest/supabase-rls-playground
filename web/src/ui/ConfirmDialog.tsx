import type { ReactNode } from 'react'
import { ErrorBanner } from '../components/ErrorBanner'
import { Modal } from './Modal'
import { buttonClass } from './styles'

type Props = {
  label: string
  message: ReactNode
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
  pending?: boolean
  error?: unknown
}

export function ConfirmDialog({ label, message, confirmLabel, onConfirm, onCancel, pending, error }: Props) {
  return (
    <Modal label={label} open onClose={onCancel}>
      <div className="flex flex-col gap-4 p-5">
        <div className="font-body text-base">{message}</div>
        <ErrorBanner error={error} />
        <div className="flex items-center gap-2">
          <button type="button" className={buttonClass('danger')} onClick={onConfirm} disabled={pending}>
            {confirmLabel}
          </button>
          <span className="flex-1" aria-hidden="true" />
          <button type="button" data-autofocus className={buttonClass('secondary')} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  )
}
