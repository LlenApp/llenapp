import { Link } from 'react-router'
import { useAuth } from '@/auth/context'
import { Button } from '@/components/ui/button'

function Centered({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-svh items-center justify-center px-4">
      <div className="max-w-sm text-center">
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{text}</p>
        <div className="mt-6 flex justify-center gap-2">{children}</div>
      </div>
    </div>
  )
}

export function NoAccessPage() {
  const { signOut, error, membership } = useAuth()
  const suspended = membership?.license.status === 'suspended'
  return (
    <Centered
      title={suspended ? 'Servicio no disponible' : 'Sin acceso'}
      text={
        error ??
        (suspended
          ? 'El servicio de esta empresa está pausado temporalmente. Consulta con el dueño de la empresa.'
          : 'Tu usuario no pertenece a ninguna empresa activa. Pide al dueño que te agregue.')
      }
    >
      <Button variant="outline" onClick={() => window.location.reload()}>
        Reintentar
      </Button>
      <Button onClick={signOut}>Salir</Button>
    </Centered>
  )
}

export function NotFoundPage() {
  return (
    <Centered title="Página no encontrada" text="La dirección que abriste no existe.">
      <Button asChild>
        <Link to="/">Ir al inicio</Link>
      </Button>
    </Centered>
  )
}
