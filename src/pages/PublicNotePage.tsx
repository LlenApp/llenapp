import { useEffect } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { ShieldCheck, ShieldX } from 'lucide-react'
import { DeliveryNote, noteSchema } from '@/components/DeliveryNote'
import { LlenappWordmark } from '@/components/Logo'
import { Skeleton } from '@/components/ui/skeleton'
import { supabase } from '@/lib/supabase'

/** Public page behind the QR: proves the note is genuine. No sign-in needed. */
export function PublicNotePage() {
  const { saleId } = useParams()
  const [params] = useSearchParams()
  const signature = params.get('s') ?? ''
  const validId = /^[0-9a-f-]{36}$/i.test(saleId ?? '')

  const note = useQuery({
    queryKey: ['public-note', saleId, signature],
    enabled: validId && /^[0-9a-f]{24}$/.test(signature),
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_public_note', { p_sale_id: saleId!, p_signature: signature })
      if (error) throw error
      return data ? noteSchema.parse(data) : null
    },
  })

  useEffect(() => {
    document.title = note.data?.company.name ? `Nota verificada · ${note.data.company.name}` : 'Verificar nota · Llenapp'
  }, [note.data?.company.name])

  const invalid = !validId || !signature || note.isError || (note.isSuccess && !note.data)

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 px-4 py-8">
      {invalid ? (
        <div className="max-w-sm rounded-2xl border bg-card p-6 text-center">
          <ShieldX className="mx-auto size-9 text-destructive" strokeWidth={1.6} aria-hidden />
          <h1 className="mt-3 font-display text-lg font-extrabold">No pudimos verificar esta nota</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            El enlace está incompleto o fue modificado. Pide a la empresa que te la envíe de nuevo.
          </p>
        </div>
      ) : note.isPending ? (
        <Skeleton className="h-96 w-full max-w-sm rounded-2xl" />
      ) : (
        <>
          <p className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3.5 py-1.5 text-xs font-semibold text-primary-text">
            <ShieldCheck className="size-4" aria-hidden />
            Nota verificada por {note.data!.company.name}
          </p>
          <DeliveryNote note={note.data!} />
        </>
      )}

      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
        <span>Con tecnología</span>
        <Link to="/" className="text-foreground hover:opacity-90">
          <LlenappWordmark size="sm" />
        </Link>
      </p>
    </main>
  )
}
