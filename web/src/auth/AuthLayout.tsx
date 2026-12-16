import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { fieldClass, buttonClass } from '../ui/styles'

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-ground text-ink">
      <header className="flex h-16 items-center justify-between gap-4 bg-signbar px-4 text-signbar-ink">
        <Link to="/" className="flex items-center gap-2 font-sign text-xl font-bold uppercase tracking-wide">
          <span aria-hidden="true" className="flex size-8 items-center justify-center bg-signbar-accent text-signbar-on-accent">
            K
          </span>
          Team Kanban
        </Link>
        <Link to="/" className="font-body text-sm text-signbar-ink underline underline-offset-2">
          Back to the demo
        </Link>
      </header>
      <main className="mx-auto mt-12 max-w-sm space-y-4 p-6">
        <h1 className="font-sign text-3xl font-bold uppercase tracking-wide">{title}</h1>
        {children}
      </main>
    </div>
  )
}

export const inputClass = `${fieldClass} mt-1 block`
export const primaryButtonClass = `${buttonClass('primary')} w-full`
export const secondaryButtonClass = `${buttonClass('secondary')} w-full`
