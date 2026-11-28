import { useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { LlenappWordmark } from '@/components/Logo'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

export function QrPosterDialog({
  companyName,
  url,
  qrSvg,
  onClose,
}: {
  companyName: string
  url: string
  qrSvg: string
  onClose: () => void
}) {
  const [layout, setLayout] = useState<'poster' | 'stickers'>('poster')
  const cleanUrl = url.replace(/^https?:\/\//, '')

  function downloadSvg() {
    if (!qrSvg) return
    const blob = new Blob([qrSvg], { type: 'image/svg+xml;charset=utf-8' })
    const href = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = href
    a.download = `qr-${companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`
    a.click()
    URL.revokeObjectURL(href)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92svh] max-w-2xl overflow-y-auto">
        <DialogHeader className="print:hidden">
          <DialogTitle>Afiche y etiquetas QR de pedidos</DialogTitle>
          <DialogDescription>
            Imprímelo para el mostrador de la planta o en papel adhesivo para tus botellones de 19 L.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="inline-flex rounded-md bg-secondary p-1">
            <button
              type="button"
              onClick={() => setLayout('poster')}
              className={cn(
                'rounded px-3 py-1.5 text-xs font-semibold transition-colors',
                layout === 'poster' ? 'bg-card text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Afiche de mostrador
            </button>
            <button
              type="button"
              onClick={() => setLayout('stickers')}
              className={cn(
                'rounded px-3 py-1.5 text-xs font-semibold transition-colors',
                layout === 'stickers' ? 'bg-card text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Etiquetas botellón (6×)
            </button>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={downloadSvg}>
              <Download aria-hidden /> QR (.svg)
            </Button>
            <Button type="button" size="sm" onClick={() => window.print()}>
              <Printer aria-hidden /> Imprimir / PDF
            </Button>
          </div>
        </div>

        {layout === 'poster' ? (
          <div className="print-sheet mx-auto w-full max-w-sm rounded-xl border-2 border-[#14161A] bg-[#F5F3EC] p-7 text-center text-[#14161A]">
            <p className="text-xs font-semibold tracking-widest text-[#57564F] uppercase">Pedidos a domicilio</p>
            <h3 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[#14161A]">{companyName}</h3>
            <p className="mt-1.5 text-sm text-[#57564F]">Escanea con la cámara de tu celular y pide tu recarga en segundos</p>

            <div className="mx-auto my-5 size-52 rounded-xl border-2 border-[#14161A] bg-white p-3.5">
              <div className="size-full [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
            </div>

            <p className="rounded-md bg-[#14161A] px-3 py-2 font-mono text-xs font-semibold text-[#F5F3EC]">{cleanUrl}</p>
            <p className="mt-2 text-xs text-[#57564F]">Pagas al recibir o antes por Pago móvil · Sin descargar nada</p>

            <div className="mt-5 flex items-center justify-center gap-1.5 border-t border-[#DEDAD0] pt-3 text-[11px] text-[#57564F]">
              <span>Con tecnología</span>
              <LlenappWordmark size="sm" mono className="text-[#14161A]" />
            </div>
          </div>
        ) : (
          <div className="print-sheet grid grid-cols-2 gap-3 rounded-lg bg-[#F5F3EC] p-4 text-[#14161A] sm:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex flex-col items-center rounded-lg border border-dashed border-[#14161A]/50 bg-white p-3 text-center">
                <p className="line-clamp-1 font-display text-xs font-extrabold text-[#14161A]">{companyName}</p>
                <p className="text-[10px] text-[#57564F]">Escanea para recargar</p>
                <div className="my-2 size-24 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
                <p className="max-w-full truncate font-mono text-[9px] font-semibold text-[#14161A]">{cleanUrl}</p>
                <div className="mt-1.5 flex items-center gap-1 text-[8px] text-[#57564F]">
                  <span>vía</span>
                  <LlenappWordmark size="sm" mono className="origin-left scale-75 text-[#14161A]" />
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
