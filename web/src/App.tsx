import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppLayout } from './auth/AppLayout'
import { AuthProvider } from './auth/AuthProvider'
import { LoginPage } from './auth/LoginPage'
import { RequireAuth } from './auth/RequireAuth'
import { SignupPage } from './auth/SignupPage'
import { BoardPage } from './boards/BoardPage'
import { InvitePage } from './invites/InvitePage'
import { PublicBoardPage } from './public/PublicBoardPage'
import { createMutationCache } from './demo/mutationCache'
import { LandingPage } from './landing/LandingPage'
import { TeamPage } from './teams/TeamPage'
import { TeamSettingsPage } from './teams/TeamSettingsPage'
import { TeamsPage } from './teams/TeamsPage'

const queryClient: QueryClient = new QueryClient({
  mutationCache: createMutationCache(() => queryClient),
  defaultOptions: { queries: { retry: false } },
})

function Placeholder({ title }: { title: string }) {
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-2xl font-semibold">{title}</h1>
    </main>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/public/boards/:boardId" element={<PublicBoardPage />} />
            <Route
              element={
                <RequireAuth>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route path="/teams" element={<TeamsPage />} />
              <Route path="/teams/:teamId" element={<TeamPage />} />
              <Route path="/teams/:teamId/settings" element={<TeamSettingsPage />} />
              <Route path="/boards/:boardId" element={<BoardPage />} />
              <Route path="/invite/:token" element={<InvitePage />} />
            </Route>
            <Route path="*" element={<Placeholder title="Not found" />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
