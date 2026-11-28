import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

declare const __BUILD_ID__: string
document.documentElement.dataset.build = __BUILD_ID__

// Recover seamlessly if a new deployment replaced lazy-loaded chunks while a tab was open.
window.addEventListener('vite:preloadError', () => {
  const key = 'llenapp:preload-reload'
  const last = Number(sessionStorage.getItem(key) ?? '0')
  if (Date.now() - last > 10_000) {
    sessionStorage.setItem(key, String(Date.now()))
    window.location.reload()
  }
})

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update())
      .catch(() => {
        // Ignore SW registration failure in restricted environments
      })
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
