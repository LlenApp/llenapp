import { beforeEach, expect, it, vi } from 'vitest'
import { createStaff } from './staff'

const { getSession, refreshSession, invoke } = vi.hoisted(() => ({
  getSession: vi.fn(),
  refreshSession: vi.fn(),
  invoke: vi.fn(),
}))
vi.mock('./supabase', () => ({ supabase: { auth: { getSession, refreshSession }, functions: { invoke } } }))

const input = { tenant_id: 'plant', full_name: 'Vendedora', role: 'seller' as const, can_dispatch: false, pin: '4839' }
const auth = (token: string) => ({ data: { session: { access_token: token } }, error: null })

beforeEach(() => {
  vi.resetAllMocks()
  getSession.mockResolvedValue(auth('current'))
})

it('sends the current session when creating a PIN-only seller', async () => {
  invoke.mockResolvedValue({ data: { user_id: 'seller' }, error: null })
  await expect(createStaff(input)).resolves.toBe('seller')
  expect(invoke).toHaveBeenCalledExactlyOnceWith('create-staff', {
    body: input, headers: { Authorization: 'Bearer current' },
  })
})

it('refreshes and retries exactly once after an authentication rejection', async () => {
  invoke.mockResolvedValueOnce({ error: { context: new Response(null, { status: 401 }) } })
    .mockResolvedValueOnce({ data: { user_id: 'seller' }, error: null })
  refreshSession.mockResolvedValue(auth('renewed'))
  await expect(createStaff(input)).resolves.toBe('seller')
  expect(refreshSession).toHaveBeenCalledTimes(1)
  expect(invoke).toHaveBeenCalledTimes(2)
  expect(invoke).toHaveBeenLastCalledWith('create-staff', {
    body: input, headers: { Authorization: 'Bearer renewed' },
  })
})

it('returns permission errors without retrying a write', async () => {
  invoke.mockResolvedValue({ error: { context: Response.json({ error: 'Solo el dueño' }, { status: 403 }) } })
  await expect(createStaff(input)).rejects.toThrow('Solo el dueño')
  expect(invoke).toHaveBeenCalledTimes(1)
  expect(refreshSession).not.toHaveBeenCalled()
})
