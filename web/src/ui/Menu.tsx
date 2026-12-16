import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import type { ReactNode } from 'react'

type MenuProps = {
  label?: string
  trigger?: ReactNode
  children: ReactNode
  align?: 'start' | 'end'
  portal?: boolean
  restoreFocus?: boolean
}

const CONTENT = 'z-50 min-w-40 border border-line bg-surface p-1 font-body text-ink shadow-lg'
const ITEM =
  'flex cursor-pointer select-none items-center px-3 py-2 text-sm outline-none data-[highlighted]:bg-column'

export function Menu({ label, trigger, children, align = 'end', portal = true, restoreFocus = true }: MenuProps) {
  const content = (
    <DropdownMenu.Content
      align={align}
      sideOffset={4}
      className={CONTENT}
      onCloseAutoFocus={restoreFocus ? undefined : (e) => e.preventDefault()}
    >
      {children}
    </DropdownMenu.Content>
  )
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger aria-label={label} className="inline-flex items-center rounded-none px-2 py-1 font-body">
        {trigger ?? '…'}
      </DropdownMenu.Trigger>
      {portal ? <DropdownMenu.Portal>{content}</DropdownMenu.Portal> : content}
    </DropdownMenu.Root>
  )
}

export function MenuItem({
  onSelect,
  danger,
  children,
}: {
  onSelect: () => void
  danger?: boolean
  children: ReactNode
}) {
  return (
    <DropdownMenu.Item onSelect={onSelect} className={`${ITEM} ${danger ? 'text-rejected' : ''}`}>
      {children}
    </DropdownMenu.Item>
  )
}

export function MenuSeparator() {
  return <DropdownMenu.Separator className="my-1 h-px bg-line" />
}
