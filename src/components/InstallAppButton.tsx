import { useEffect, useState, useSyncExternalStore } from 'react'
import { Download, MonitorSmartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((fn) => fn())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferredPrompt = e as BeforeInstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    notify()
  })
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

function isStandaloneMode() {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    Boolean((window.navigator as { standalone?: boolean }).standalone)
  )
}

/**
 * Installs LlenApp as a standalone desktop/mobile program (no browser tabs or URL bar).
 * Uses the native Chromium install prompt when available, or opens simple instructions.
 */
export function InstallAppButton({
  variant = 'outline',
  size = 'sm',
  className,
  label = 'Instalar programa',
}: {
  variant?: 'default' | 'outline' | 'ghost' | 'secondary'
  size?: 'default' | 'sm' | 'lg'
  className?: string
  label?: string
}) {
  const promptReady = useSyncExternalStore(subscribe, () => deferredPrompt !== null, () => false)
  const [standalone, setStandalone] = useState(isStandaloneMode)
  const [guideOpen, setGuideOpen] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(display-mode: standalone)')
    const update = () => setStandalone(isStandaloneMode())
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  if (standalone) return null

  async function handleClick() {
    if (deferredPrompt) {
      await deferredPrompt.prompt()
      await deferredPrompt.userChoice.catch(() => null)
      deferredPrompt = null
      notify()
      return
    }
    setGuideOpen(true)
  }

  return (
    <>
      <Button type="button" variant={variant} size={size} className={className} onClick={handleClick}>
        {promptReady ? <Download aria-hidden /> : <MonitorSmartphone aria-hidden />}
        {label}
      </Button>

      {guideOpen && (
        <Dialog open onOpenChange={(open) => !open && setGuideOpen(false)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Instalar LlenApp como programa</DialogTitle>
              <DialogDescription>
                Ábrelo desde tu Escritorio o pantalla de inicio en su propia ventana, sin pestañas del navegador y con soporte ante cortes de internet.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              <div className="rounded-md border bg-secondary/40 p-3">
                <p className="font-semibold">En PC o Laptop (Windows / Chrome / Edge)</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Haz clic en el icono de <strong>Instalar LlenApp</strong> a la derecha de la barra de direcciones (o menú <strong>⋮ → Guardar y compartir → Instalar LlenApp</strong>) y marca <em>Crear acceso directo en el escritorio</em>.
                </p>
              </div>
              <div className="rounded-md border bg-secondary/40 p-3">
                <p className="font-semibold">En teléfono Android</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Toca el menú <strong>⋮</strong> de Chrome y elige <strong>Instalar aplicación</strong> o <strong>Agregar a la pantalla principal</strong>.
                </p>
              </div>
              <div className="rounded-md border bg-secondary/40 p-3">
                <p className="font-semibold">En iPhone o iPad (Safari)</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Toca el botón <strong>Compartir</strong> abajo y selecciona <strong>Agregar a inicio</strong>.
                </p>
              </div>
            </div>
            <div className="flex justify-end">
              <Button onClick={() => setGuideOpen(false)}>Entendido</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
