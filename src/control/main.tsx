import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@/index.css'
import { ContextMenuGuard } from '@/components/ContextMenuGuard'
import { ControlApp } from './ControlApp'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ContextMenuGuard />
      <ControlApp />
    </QueryClientProvider>
  </StrictMode>,
)
