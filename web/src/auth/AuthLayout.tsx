import type { ReactNode } from 'react'

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto mt-16 max-w-sm space-y-4 p-6">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </main>
  )
}

export const inputClass = 'mt-1 block w-full rounded border border-gray-300 px-3 py-2'
export const primaryButtonClass = 'w-full rounded bg-blue-600 px-3 py-2 text-white disabled:opacity-50'
