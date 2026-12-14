import { Link, useParams } from 'react-router'
import { ErrorBanner } from '../components/ErrorBanner'
import { useTeam } from './api'

export function TeamPage() {
  const { teamId = '' } = useParams()
  const team = useTeam(teamId)

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <ErrorBanner error={team.error} />
      {team.data === null && <p>Team not found, or you are not a member.</p>}
      {team.data && (
        <>
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-semibold">{team.data.name}</h1>
            <Link className="text-sm text-blue-700 hover:underline" to={`/teams/${teamId}/settings`}>
              Settings
            </Link>
          </div>
          <p className="text-sm text-gray-600">Boards will appear here.</p>
        </>
      )}
    </main>
  )
}
