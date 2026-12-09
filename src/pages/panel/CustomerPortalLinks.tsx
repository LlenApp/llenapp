import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ErrorText } from '@/components/Field'
import { toSpanishError } from '@/lib/errors'
import { formatPhone } from '@/lib/orders'
import { supabase } from '@/lib/supabase'

const linksSchema = z.array(z.object({
  user_id: z.uuid(), name: z.string(), phone: z.string(), document: z.string(),
  email: z.string().nullable(), linked: z.boolean(), can_link: z.boolean(),
}))

export function CustomerPortalLinks({ customerId, tenantId }: { customerId: string; tenantId: string }) {
  const queryClient = useQueryClient()
  const key = ['customer-portal-links', customerId] as const
  const profiles = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_customer_portal_links', { p_customer_id: customerId })
      if (error) throw error
      return linksSchema.parse(data)
    },
  })
  const confirm = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('confirm_customer_portal_link', { p_customer_id: customerId, p_user_id: id })
      if (error) throw error
    },
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: key }),
      queryClient.invalidateQueries({ queryKey: ['customer-detail', customerId] }),
      queryClient.invalidateQueries({ queryKey: ['customers-db', tenantId] }),
    ]),
  })

  if (!profiles.data?.length && !profiles.isError) return null
  return (
    <section className="my-4 space-y-3 rounded-xl border bg-card p-4" aria-labelledby="customer-portal-links-title">
      <h2 id="customer-portal-links-title" className="font-semibold">Perfil del portal</h2>
      <ErrorText>{profiles.isError ? toSpanishError(profiles.error) : confirm.isError ? toSpanishError(confirm.error) : null}</ErrorText>
      <ul className="divide-y">
        {profiles.data?.map((profile) => (
          <li key={profile.user_id} className="flex flex-wrap items-start justify-between gap-3 py-2">
            <div className="min-w-0 space-y-1 text-sm">
              <p className="font-medium">{profile.name}</p>
              <p className="break-words text-muted-foreground">{[profile.email, profile.document, formatPhone(profile.phone)].filter(Boolean).join(' · ')}</p>
            </div>
            {profile.linked ? <Badge variant="success">Vinculado</Badge>
              : profile.can_link ? <Button size="sm" type="button" variant="outline" disabled={confirm.isPending}
                onClick={() => confirm.mutate(profile.user_id)}>Confirmar vínculo</Button>
              : <Badge variant="warning">Revisar cédula y celular</Badge>}
          </li>
        ))}
      </ul>
    </section>
  )
}
