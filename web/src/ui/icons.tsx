import type { SVGProps } from 'react'

// Authored signage icons: one 24px grid, one 2.5 stroke, square caps. Always decorative (aria-hidden).
function Icon({ size = 18, children, ...rest }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="square"
      strokeLinejoin="miter"
      {...rest}
    >
      {children}
    </svg>
  )
}

type P = { size?: number; className?: string }

export function UserIcon(p: P) {
  return (
    <Icon {...p}>
      <rect x="8" y="3" width="8" height="8" />
      <path d="M4 21v-4h16v4" />
    </Icon>
  )
}

export function GhostIcon(p: P) {
  return (
    <Icon {...p}>
      <path d="M5 21V4h14v17l-3.5-3L12 21l-3.5-3z" />
      <path d="M9 10h.01M15 10h.01" strokeWidth={4} />
    </Icon>
  )
}

export function SunIcon(p: P) {
  return (
    <Icon {...p}>
      <rect x="8" y="8" width="8" height="8" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" />
    </Icon>
  )
}

export function MoonIcon(p: P) {
  return (
    <Icon {...p}>
      <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />
    </Icon>
  )
}

export function ArrowRightIcon(p: P) {
  return (
    <Icon {...p}>
      <path d="M3 12h17M13 5l7 7-7 7" />
    </Icon>
  )
}

export function ArrowLeftIcon(p: P) {
  return (
    <Icon {...p}>
      <path d="M21 12H4M11 5l-7 7 7 7" />
    </Icon>
  )
}

export function ChevronLeftIcon(p: P) {
  return (
    <Icon {...p}>
      <path d="M15 5l-7 7 7 7" />
    </Icon>
  )
}

export function ChevronDownIcon(p: P) {
  return (
    <Icon {...p}>
      <path d="M5 9l7 7 7-7" />
    </Icon>
  )
}

export function DotsIcon(p: P) {
  return (
    <Icon {...p}>
      <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth={4} />
    </Icon>
  )
}

export function CrossIcon(p: P) {
  return (
    <Icon {...p}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Icon>
  )
}

export function PlusIcon(p: P) {
  return (
    <Icon {...p}>
      <path d="M12 5v14M5 12h14" />
    </Icon>
  )
}

export function CommentIcon(p: P) {
  return (
    <Icon {...p}>
      <path d="M4 4h16v12H10l-5 4v-4H4z" />
    </Icon>
  )
}

export function GripIcon(p: P) {
  return (
    <Icon {...p}>
      <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth={4} />
    </Icon>
  )
}

export function ExpandIcon(p: P) {
  return (
    <Icon {...p}>
      <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
    </Icon>
  )
}

export function RestoreIcon(p: P) {
  return (
    <Icon {...p}>
      <path d="M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7" />
    </Icon>
  )
}

export function ChevronRightIcon(p: P) {
  return (
    <Icon {...p}>
      <path d="M9 5l7 7-7 7" />
    </Icon>
  )
}
