import { z } from 'zod'

export const rateSchema = z
  .object({
    rate_ves: z.coerce.number(),
    rate_date: z.string(),
    source: z.enum(['bcv', 'manual']),
  })
  .nullable()
