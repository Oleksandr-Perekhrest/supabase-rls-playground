import { describeError } from '../lib/rls'

export function ErrorBanner({ error }: { error: unknown }) {
  if (error === null || error === undefined) return null
  return (
    <div role="alert" className="rounded-none border border-rejected border-l-4 bg-surface px-3 py-2 font-body text-sm text-rejected">
      {describeError(error)}
    </div>
  )
}
