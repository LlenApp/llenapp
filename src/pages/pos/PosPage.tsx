import { LogOut, ShoppingCart } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/Logo'

/** Placeholder for the plant POS (Phase 1: products, PIN, F1–F9 shortcuts). */
export function PosPage() {
  const { user, membership, signOut } = useAuth()

  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex h-14 items-center justify-between border-b bg-card px-4">
        <Logo name={membership?.tenant_name} />
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">{user?.full_name}</span>
          <Button variant="ghost" size="sm" onClick={signOut}>
            <LogOut aria-hidden />
            Salir
          </Button>
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <ShoppingCart className="mx-auto size-8 text-muted-foreground" strokeWidth={1.5} aria-hidden />
          <h1 className="mt-4 text-lg font-semibold">Punto de venta</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Aquí se harán las ventas en planta. Se construye en la Fase 1.
          </p>
        </div>
      </main>
    </div>
  )
}
