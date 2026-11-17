import { useParams, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { ShieldCheck, ShieldX } from 'lucide-react'
import { DeliveryNote, noteSchema } from '@/components/DeliveryNote'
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

  const invalid = !validId || !signature || note.isError || (note.isSuccess && !note.data)

  return (
    <main className="flex min-h-svh flex-col items-center gap-4 px-4 py-8">
      {invalid ? (
        <div className="max-w-sm text-center">
          <ShieldX className="mx-auto size-8 text-destructive" strokeWidth={1.5} aria-hidden />
          <h1 className="mt-3 text-lg font-semibold">No pudimos verificar esta nota</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            El enlace está incompleto o fue modificado. Pide a la empresa que te la envíe de nuevo.
          </p>
        </div>
      ) : note.isPending ? (
        <Skeleton className="h-96 w-full max-w-sm" />
      ) : (
        <>
          <p className="flex items-center gap-2 text-sm text-primary">
            <ShieldCheck className="size-4" aria-hidden />
            Nota verificada por {note.data!.company.name}
          </p>
          <DeliveryNote note={note.data!} />
        </>
      )}
    </main>
  )
}
