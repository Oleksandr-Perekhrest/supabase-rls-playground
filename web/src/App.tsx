import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'

const queryClient = new QueryClient({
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
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<Placeholder title="Log in" />} />
          <Route path="*" element={<Placeholder title="Not found" />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
