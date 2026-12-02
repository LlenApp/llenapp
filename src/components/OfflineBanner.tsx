import { useSyncExternalStore } from 'react'
import { WifiOff } from 'lucide-react'

function subscribe(callback: () => void) {
  window.addEventListener('online', callback)
  window.addEventListener('offline', callback)
  return () => {
    window.removeEventListener('online', callback)
    window.removeEventListener('offline', callback)
  }
}

export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true)
}

/** Thin warning bar shown while the device has no internet. */
export function OfflineBanner() {
  const online = useOnline()
  if (online) return null
  return (
    <div role="status" className="sticky top-0 z-50 flex items-center justify-center gap-2 border-b border-warning/30 bg-warning-muted px-4 py-1.5 text-center text-xs text-warning print:hidden">
      <WifiOff className="size-3.5 shrink-0" aria-hidden />
      Sin internet. Las ventas del punto de venta se guardan en este equipo y se envían solas al volver; lo demás espera la conexión.
    </div>
  )
}
