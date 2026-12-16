import { Modal } from '../ui/Modal'
import { Rail } from './Rail'

export function RailDrawer({
  open,
  onClose,
  panel,
  boardId,
  teamId,
}: {
  open: boolean
  onClose: () => void
  panel: boolean
  boardId: string | null
  teamId: string | null
}) {
  return (
    <Modal label="Side panel" variant="sheet" open={open} onClose={onClose}>
      <div className="flex h-dvh flex-col">
        <div className="flex shrink-0 items-center justify-between border-b border-line px-3 py-2">
          <span className="font-sign text-lg font-semibold uppercase tracking-wide">{panel ? 'RLS & activity' : 'Activity'}</span>
          <button type="button" data-autofocus onClick={onClose} className="px-2 py-1 font-sign text-sm font-semibold uppercase tracking-wider">
            Close
          </button>
        </div>
        <Rail variant="sheet" panel={panel} boardId={boardId} teamId={teamId} />
      </div>
    </Modal>
  )
}
