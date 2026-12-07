import { z } from 'zod'
import { noteSchema, type Note } from '@/components/DeliveryNote'
import type { Database } from '@/lib/database.types'
import { isNetworkError } from '@/lib/errors'
import { supabase } from '@/lib/supabase'

export type SaleRequest = Database['public']['Functions']['create_sale']['Args']
export type SaleNote = { note: Note; warning: boolean }

const saleSchema = z.object({ sale_id: z.uuid(), stock_warning: z.boolean() })
export type ConfirmedSale = z.infer<typeof saleSchema>

type SaleOutcome =
  | { kind: 'completed'; receipt: SaleNote }
  | { kind: 'receipt-unavailable'; sale: ConfirmedSale }
  | { kind: 'unconfirmed' }
  | { kind: 'rejected'; error: unknown }

/** A retry uses the original request. Once recorded, only the note is fetched. */
export async function submitOnlineSale(request: SaleRequest, confirmed: ConfirmedSale | null): Promise<SaleOutcome> {
  let sale = confirmed
  try {
    if (!sale) {
      const { data, error, status } = await supabase.rpc('create_sale', request).abortSignal(AbortSignal.timeout(15_000))
      if (error) {
        if (status >= 500 || isNetworkError(error)) return { kind: 'unconfirmed' }
        return { kind: 'rejected', error }
      }
      const result = saleSchema.safeParse(data)
      if (!result.success || result.data.sale_id !== request.p_sale_id) return { kind: 'unconfirmed' }
      sale = result.data
    }

    const { data, error } = await supabase
      .rpc('get_sale_note', { p_sale_id: sale.sale_id })
      .abortSignal(AbortSignal.timeout(15_000))
    if (!error) {
      const note = noteSchema.safeParse(data)
      if (note.success && note.data.id === sale.sale_id) {
        return { kind: 'completed', receipt: { note: note.data, warning: sale.stock_warning } }
      }
    }
  } catch {
    // A transport exception cannot establish whether the server committed the sale.
  }
  return sale ? { kind: 'receipt-unavailable', sale } : { kind: 'unconfirmed' }
}
