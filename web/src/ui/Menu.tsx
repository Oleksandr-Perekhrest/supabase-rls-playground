import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import type { ReactNode, RefObject } from 'react'
import { DotsIcon } from './icons'

type MenuProps = {
  label?: string
  trigger?: ReactNode
  children: ReactNode
  align?: 'start' | 'end'
  portal?: boolean
  onCloseAutoFocus?: (e: Event) => void
  triggerRef?: RefObject<HTMLButtonElement | null>
}

const CONTENT = 'z-50 min-w-40 border border-line bg-surface p-1 font-body text-ink shadow-lg'
const ITEM =
  'flex cursor-pointer select-none items-center px-3 py-2 text-sm outline-none data-[highlighted]:bg-column data-[highlighted]:outline-solid data-[highlighted]:outline-2 data-[highlighted]:-outline-offset-2 data-[highlighted]:outline-focus'

export function Menu({ label, trigger, children, align = 'end', portal = true, onCloseAutoFocus, triggerRef }: MenuProps) {
  const content = (
    <DropdownMenu.Content
      align={align}
      sideOffset={4}
      className={CONTENT}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      {children}
    </DropdownMenu.Content>
  )
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger ref={triggerRef} aria-label={label} className="inline-flex items-center rounded-none px-2 py-1 font-body">
        {trigger ?? <DotsIcon />}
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
