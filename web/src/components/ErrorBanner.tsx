import { describeError } from '../lib/rls'

export function ErrorBanner({ error }: { error: unknown }) {
  if (error === null || error === undefined) return null
  return (
    <div role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
      {describeError(error)}
    </div>
  )
}
