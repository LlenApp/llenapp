import { beforeEach, describe, expect, it, vi } from 'vitest'
import { supabase } from '@/lib/supabase'
import { submitOnlineSale, type SaleRequest } from './onlineSale'

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn() } }))

const request: SaleRequest = {
  p_tenant_id: 'a0e88559-dcf3-4771-bffe-543553740db8',
  p_sale_id: 'ca52da0a-0644-40cd-9668-bf73bd213abc',
  p_items: [{ product_id: '9e9677c7-4f71-435f-8015-7c1f8ed1a5f2', qty: 1 }],
  p_payments: [{ method: 'cash_usd', amount: 1 }],
}
const sale = { sale_id: request.p_sale_id, stock_warning: false }
const note = {
  id: sale.sale_id, number: 42, status: 'completed', created_at: '2026-12-07T18:00:00Z',
  timezone: 'America/Caracas',
  company: { name: 'Planta', legal_name: null, tax_id: null, phone: null, address: null },
  seller: 'Vendedor', customer_name: null, rate_ves: 100, rate_date: '2026-12-07',
  total_usd: 1, total_ves: 100, paid_usd: 1, change_usd: 0, change_ves: 0,
  voided_at: null, items: [], payments: [], signature: 'receipt-signature',
}
const rpc = vi.mocked(supabase.rpc)

function respond(data: unknown, error: unknown = null, status = 200) {
  const abortSignal = vi.fn().mockResolvedValue({ data, error, status })
  rpc.mockReturnValueOnce({ abortSignal } as unknown as ReturnType<typeof supabase.rpc>)
}

beforeEach(() => rpc.mockReset())

describe('online POS sale', () => {
  it('retries an unconfirmed response with the same ID and payment', async () => {
    respond(null, { message: 'Failed to fetch' }, 0)
    expect(await submitOnlineSale(request, null)).toEqual({ kind: 'unconfirmed' })
    expect(rpc).toHaveBeenCalledTimes(1)

    respond({ ...sale, duplicate: true })
    respond(note)
    expect(await submitOnlineSale(request, null)).toEqual({
      kind: 'completed',
      receipt: { note, warning: false },
    })
    expect(rpc.mock.calls).toEqual([
      ['create_sale', request],
      ['create_sale', request],
      ['get_sale_note', { p_sale_id: sale.sale_id }],
    ])
  })

  it('fetches only the server note when the sale was already confirmed', async () => {
    respond(sale)
    respond(null, { message: 'TimeoutError' }, 0)
    expect(await submitOnlineSale(request, null)).toEqual({ kind: 'receipt-unavailable', sale })

    respond(note)
    expect((await submitOnlineSale(request, sale)).kind).toBe('completed')
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(['create_sale', 'get_sale_note', 'get_sale_note'])
  })

  it('does not make a receipt for a rejection', async () => {
    const error = { code: '23505', message: 'Referencia ya registrada' }
    respond(null, error, 409)
    expect(await submitOnlineSale(request, null)).toEqual({ kind: 'rejected', error })
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('requires the server note to belong to the charged sale', async () => {
    respond(sale)
    respond({ ...note, id: request.p_tenant_id })
    expect(await submitOnlineSale(request, null)).toEqual({ kind: 'receipt-unavailable', sale })
  })
})
