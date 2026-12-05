import { useInfiniteQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { ErrorText } from '@/components/Field'
import { formatDateTime } from '@/lib/format'
import { callControl, type ControlCredentials } from './api'

type AuditEvent = {
  id: number
  operator_id: string
  action: string
  tenant_id: string | null
  attempted_at: string
  http_status: number | null
}

const labels: Record<string, string> = {
  set_module: 'Cambiar módulo', set_license: 'Cambiar licencia', create_tenant: 'Crear empresa',
  add_owner: 'Agregar dueño', remove_member: 'Quitar acceso', reset_tenant: 'Reiniciar empresa',
  delete_tenant: 'Eliminar empresa',
}

export function ControlAudit({ creds }: { creds: ControlCredentials }) {
  const history = useInfiniteQuery({
    queryKey: ['control-operator-audit'],
    initialPageParam: null as number | null,
    queryFn: async ({ pageParam }) => {
      const { events } = await callControl<{ events: AuditEvent[] }>(creds, {
        action: 'operator_audit', before: pageParam ?? undefined,
      })
      const rows = events.slice(0, 50)
      return { rows, next: events.length > rows.length ? rows.at(-1)?.id : undefined }
    },
    getNextPageParam: (page) => page.next,
  })
  const rows = history.data?.pages.flatMap((page) => page.rows) ?? []
  return (
    <section className="space-y-4">
      <h1 className="font-display text-2xl font-bold">Auditoría de Control</h1>
      <Button variant="outline" disabled={history.isFetching} onClick={() => void history.refetch()}>Actualizar</Button>
      <ErrorText>{history.isError ? 'No se pudo cargar la auditoría.' : null}</ErrorText>
      {history.isPending && <p role="status">Cargando operaciones…</p>}
      {history.isSuccess && rows.length === 0 && <p>Sin operaciones registradas.</p>}
      <ul className="divide-y overflow-hidden rounded-xl border">
        {rows.map((event) => (
          <li key={event.id} className="space-y-1 p-4 text-sm">
            <p className="font-semibold">{labels[event.action] ?? event.action}</p>
            <p>{formatDateTime(event.attempted_at)} · {event.http_status === null ? 'Resultado sin registrar' :
              event.http_status < 300 ? 'Completada' : event.http_status < 500 ? 'Rechazada' : 'Error'}</p>
            <p className="break-all text-muted-foreground">Operador {event.operator_id}</p>
            {event.tenant_id && <p className="break-all text-muted-foreground">Empresa {event.tenant_id}</p>}
          </li>
        ))}
      </ul>
      {history.hasNextPage && <Button variant="outline" disabled={history.isFetchingNextPage}
        onClick={() => void history.fetchNextPage()}>Cargar operaciones anteriores</Button>}
    </section>
  )
}
