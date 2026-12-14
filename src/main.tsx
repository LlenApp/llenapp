import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

declare const __BUILD_ID__: string
document.documentElement.dataset.build = __BUILD_ID__

const root = createRoot(document.getElementById('root')!)

if (/^\/demo(?:-llenapp)?\/?$/i.test(location.pathname)) {
  void import('./pages/public/DemoApp').then(({ DemoApp }) => {
    root.render(<StrictMode><DemoApp /></StrictMode>)
  })
} else {
  const app = import('./App.tsx')
  startPlantApp()
  void app.then(({ default: App }) => {
    root.render(<StrictMode><App /></StrictMode>)
  })
}

function startPlantApp() {
  // Retire data left in this browser by the old offline POS.
  try {
    const prefixes = [
      'llenapp-context:',
      'llenapp-pos-pins:',
      'llenapp-pos-pin-fails:',
      'llenapp-pos-snapshot:',
      'llenapp-pos-shift:',
      'llenapp-pos-queue:',
    ]
    for (const key of Object.keys(localStorage)) {
      if (prefixes.some((prefix) => key.startsWith(prefix))) localStorage.removeItem(key)
    }
  } catch {
    // The app can run when browser storage is unavailable.
  }

  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker.getRegistration('/sw.js')
      .then((registration) => {
        if (registration?.active?.scriptURL === new URL('/sw.js', location.origin).href) return registration.update()
      })
      .catch(() => undefined)
  }

  // Recover seamlessly if a new deployment replaced lazy-loaded chunks while a tab was open.
  window.addEventListener('vite:preloadError', () => {
    const key = 'llenapp:preload-reload'
    const last = Number(sessionStorage.getItem(key) ?? '0')
    if (Date.now() - last > 10_000) {
      sessionStorage.setItem(key, String(Date.now()))
      window.location.reload()
    }
  })
}
