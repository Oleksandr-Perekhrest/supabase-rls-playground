import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { FreshQueryClient } from './lib/queryClient'
import { createBrowserRouter, createRoutesFromElements, Route, RouterProvider } from 'react-router'
import { AppLayout } from './auth/AppLayout'
import { AuthProvider } from './auth/AuthProvider'
import { LoginPage } from './auth/LoginPage'
import { RequireAuth } from './auth/RequireAuth'
import { SignupPage } from './auth/SignupPage'
import { BoardPage } from './boards/BoardPage'
import { InvitePage } from './invites/InvitePage'
import { PublicBoardPage } from './public/PublicBoardPage'
import { DemoHome } from './demo/DemoHome'
import { createMutationCache } from './demo/mutationCache'
import { LandingPage } from './landing/LandingPage'
import { NotFoundPage } from './shell/NotFoundPage'
import { TeamPage } from './teams/TeamPage'
import { TeamSettingsPage } from './teams/TeamSettingsPage'
import { TeamsPage } from './teams/TeamsPage'

const queryClient: QueryClient = new FreshQueryClient({
  mutationCache: createMutationCache(() => queryClient),
  defaultOptions: { queries: { retry: false } },
})

// A data router, so the card dialog can block Back while it has unsaved changes (useBlocker).
const router = createBrowserRouter(
  createRoutesFromElements(
    <>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/public/boards/:boardId" element={<PublicBoardPage />} />
      <Route path="/demo" element={<RequireAuth><DemoHome /></RequireAuth>} />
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
      <Route path="*" element={<NotFoundPage />} />
    </>,
  ),
)

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  )
}
