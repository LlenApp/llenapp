import { AlertTriangle, CloudOff, Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useOnline } from '@/components/OfflineBanner'
import { formatDateTime, formatUsd } from '@/lib/format'
import { isFailed } from './offlinePos'
import type { OfflineQueue } from './useOfflineQueue'

/** Sales kept on this device: what is waiting, what the server rejected and why. */
export function OfflineQueueDialog({
  offline,
  canDiscard,
  onClose,
}: {
  offline: OfflineQueue
  canDiscard: boolean
  onClose: () => void
}) {
  const online = useOnline()
  const { queue, failed, syncing } = offline

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Ventas guardadas en este equipo</DialogTitle>
          <DialogDescription>
            {online
              ? 'Se envían solas. Las que tienen error esperan a que alguien las revise.'
              : 'Sin internet. Se enviarán solas cuando vuelva la conexión.'}
          </DialogDescription>
        </DialogHeader>

        {queue.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Todo enviado.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {queue.map((s) => (
              <li key={s.saleId} className="space-y-1 p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    {isFailed(s) ? (
                      <AlertTriangle className="size-4 text-destructive" aria-label="Con error" />
                    ) : (
                      <CloudOff className="size-4 text-warning" aria-label="Sin enviar" />
                    )}
                    {formatDateTime(s.createdAt)}
                  </span>
                  <span className="font-mono text-sm font-semibold tabular-nums">{formatUsd(s.totalUsd)}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {s.sellerName || 'Vendedor'} · {s.items.map((i) => `${i.qty} ${i.name}`).join(', ')}
                </p>
                {isFailed(s) && (
                  <div className="flex items-start justify-between gap-3">
                    <p role="alert" className="text-xs font-medium text-destructive">{s.error}</p>
                    {canDiscard && (
                      <Button
                        variant="ghost"
                        size="xs"
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => {
                          if (window.confirm('¿Descartar esta venta? No quedará registrada en el sistema. Anótala antes si el dinero se cobró.')) {
                            offline.discard(s.saleId)
                          }
                        }}
                      >
                        Descartar
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cerrar
          </Button>
          {queue.length > 0 && (
            <Button onClick={() => void offline.sync(true)} disabled={!online || syncing}>
              {syncing ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
              {failed > 0 ? 'Reintentar todas' : 'Enviar ahora'}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
