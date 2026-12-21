import { Modal } from '../ui/Modal'
import { Rail } from './Rail'
import { SidePanelTab } from './SidePanelTab'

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
      <div className="relative flex h-dvh flex-col pl-7">
        <SidePanelTab boardId={boardId} direction="close" placement="sheet" onClick={onClose} />
        <div className="flex shrink-0 items-center border-b border-line px-3 py-2">
          <span className="font-sign text-lg font-semibold uppercase tracking-wide">{panel ? 'RLS & activity' : 'Activity'}</span>
        </div>
        <Rail variant="sheet" panel={panel} boardId={boardId} teamId={teamId} />
      </div>
    </Modal>
  )
}
