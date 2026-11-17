import { useEffect, useState } from 'react'
import { MessageCircle, Plus, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, WarningBox } from '@/components/Field'
import { DeliveryNote, noteUrl, noteWhatsAppText, whatsAppHref, type Note } from '@/components/DeliveryNote'

const PAPER_KEY = 'note-paper'

function readPaper(): '58' | '80' {
  try {
    return localStorage.getItem(PAPER_KEY) === '58' ? '58' : '80'
  } catch {
    return '80'
  }
}

/** After charging: show the note, send it by WhatsApp or print it. Enter = new sale. */
export function NoteScreen({ note, warning, onNewSale }: { note: Note; warning: boolean; onNewSale: () => void }) {
  const [phone, setPhone] = useState('')
  const [paper, setPaper] = useState<'58' | '80'>(readPaper)
  const link = note.signature ? noteUrl(note.id, note.signature) : undefined

  useEffect(() => {
    document.documentElement.dataset.paper = paper
    try {
      localStorage.setItem(PAPER_KEY, paper)
    } catch {
      // ignore: preference only
    }
  }, [paper])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement) return
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault()
        onNewSale()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onNewSale])

  const waHref = link ? whatsAppHref(noteWhatsAppText(note, link), phone) : undefined

  return (
    <main className="flex flex-1 flex-col items-center gap-6 p-4 lg:flex-row lg:items-start lg:justify-center lg:p-8">
      <DeliveryNote note={note} link={link} />

      <div className="w-full max-w-sm space-y-4">
        <div>
          <h1 className="text-lg font-semibold">Venta registrada</h1>
          <p className="text-sm text-muted-foreground">Envía la nota o imprímela si el cliente la pide.</p>
        </div>

        {warning && (
          <WarningBox>
            Se vendió sin suficiente agua o existencia registrada. Avísale al dueño para que revise el inventario.
          </WarningBox>
        )}

        <div className="space-y-2 rounded-lg border bg-card p-4">
          <label htmlFor="wa-phone" className="text-sm font-medium">
            WhatsApp del cliente (opcional)
          </label>
          <Input
            id="wa-phone"
            inputMode="tel"
            placeholder="0412 123 4567"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/[^\d+ ]/g, '').slice(0, 16))}
            className="font-mono"
          />
          <Button asChild variant="outline" className="w-full" disabled={!waHref}>
            <a href={waHref} target="_blank" rel="noreferrer">
              <MessageCircle aria-hidden />
              Enviar por WhatsApp
            </a>
          </Button>
        </div>

        <div className="flex gap-2">
          <Select aria-label="Papel" value={paper} onChange={(e) => setPaper(e.target.value as '58' | '80')} className="w-28">
            <option value="80">80 mm</option>
            <option value="58">58 mm</option>
          </Select>
          <Button variant="outline" className="flex-1" onClick={() => window.print()}>
            <Printer aria-hidden />
            Imprimir o PDF
          </Button>
        </div>

        <Button size="pos" className="h-14 w-full" onClick={onNewSale} autoFocus>
          <Plus aria-hidden />
          Nueva venta
          <kbd className="font-mono text-xs opacity-70">Enter</kbd>
        </Button>
      </div>
    </main>
  )
}
