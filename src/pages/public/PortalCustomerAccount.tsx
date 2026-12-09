import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { ErrorText, Field, Select } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { normalizeCustomerDocument } from '@/lib/plantOperations'
import { personNameSchema, sanitizeVePhone, vePhoneSchema } from '@/lib/validation'
import { toSpanishError } from '@/lib/errors'
import { PortalPrivacyNotice } from './PortalPrivacyNotice'
import { portalProfileSchema, type PortalProfile, type usePortalCustomer } from './usePortalCustomer'

type Zone = { id: string; name: string }
const emailSchema = z.email()

type Account = ReturnType<typeof usePortalCustomer>

export function PortalCustomerAccount({ account, slug, zones }: {
  account: Account
  slug: string
  zones: Zone[]
}) {
  const [open, setOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState<string | null>(null)
  const queryClient = useQueryClient()
  return (
    <div className="space-y-2 rounded-xl border bg-background/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">Mi perfil</p>
          <p className="break-all text-xs text-muted-foreground">
            {account.session?.user.email ?? 'Guarda tus datos y tu dirección para el próximo pedido.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" type="button" size="sm" onClick={() => setOpen(true)}>
            {account.session ? (account.profile.data ? 'Editar perfil' : 'Completar perfil') : 'Entrar o registrarme'}
          </Button>
          {account.session && <Button variant="ghost" type="button" size="sm" disabled={signingOut} onClick={() => {
            setSigningOut(true)
            setSignOutError(null)
            const key = account.key
            void account.client.auth.signOut({ scope: 'local' }).then(({ error }) => {
              if (error) setSignOutError(toSpanishError(error))
              else {
                queryClient.removeQueries({ queryKey: key, exact: true })
                setOpen(false)
              }
            }).catch((error) => setSignOutError(toSpanishError(error))).finally(() => setSigningOut(false))
          }}>Salir de mi perfil</Button>}
        </div>
      </div>
      {signOutError && <ErrorText>{signOutError}</ErrorText>}
      {open && (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent className="max-h-[90svh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{account.session ? 'Datos para tus pedidos' : 'Acceso al portal de pedidos'}</DialogTitle>
              <DialogDescription>
                {account.session ? 'Guarda tu dirección habitual para pedidos en esta planta.' : 'Te enviamos un código a tu correo para entrar.'}
              </DialogDescription>
            </DialogHeader>
            <PortalPrivacyNotice />
            {!account.session ? <PortalEmailLogin client={account.client} />
              : account.profile.isPending ? <p role="status">Cargando tu perfil…</p>
              : account.profile.isError ? (
                <>
                  <ErrorText>{toSpanishError(account.profile.error)}</ErrorText>
                  <Button type="button" onClick={() => void account.profile.refetch()}>Reintentar</Button>
                </>
              )
              : <PortalProfileForm account={account} slug={slug} zones={zones} onSave={() => setOpen(false)} />}
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}

function PortalEmailLogin({ client }: { client: Account['client'] }) {
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [token, setToken] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const normalizedEmail = email.trim().toLowerCase()

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError(null)
    if (!sentTo && !emailSchema.safeParse(normalizedEmail).success) {
      setError('Escribe un correo válido.')
      return
    }
    setBusy(true)
    try {
      if (sentTo) {
        const { error } = await client.auth.verifyOtp({ email: sentTo, token, type: 'email' })
        if (error) {
          setError(error.code === 'otp_expired' ? 'El código no es válido o venció. Solicita otro.' : toSpanishError(error))
        }
      } else {
        const { error } = await client.auth.signInWithOtp({ email: normalizedEmail, options: { shouldCreateUser: true } })
        if (error) throw error
        setSentTo(normalizedEmail)
      }
    } catch (error) {
      const status = (error as { status?: number } | null)?.status
      setError(status === 429 ? 'Espera un momento antes de pedir otro código.' : toSpanishError(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {sentTo ? <>
        <p className="text-sm break-all" role="status">Enviamos un código a {sentTo}.</p>
        <Field id="portal-code" label="Código de correo">
          <Input id="portal-code" inputMode="numeric" autoComplete="one-time-code" autoFocus value={token}
            onChange={(e) => setToken(e.target.value.replace(/\D/g, '').slice(0, 6))} disabled={busy} />
        </Field>
        <Button type="submit" disabled={busy || token.length !== 6}>Verificar código</Button>{' '}
        <Button variant="ghost" type="button" disabled={busy} onClick={() => {
          setToken('')
          setSentTo('')
          setError(null)
        }}>Cambiar correo o solicitar otro código</Button>
      </> : <>
        <Field id="portal-email" label="Correo">
          <Input id="portal-email" type="email" autoComplete="email" autoFocus value={email}
            onChange={(e) => setEmail(e.target.value)} disabled={busy} />
        </Field>
        <Button type="submit" disabled={busy}>Enviar código</Button>
      </>}
      {error && <ErrorText>{error}</ErrorText>}
    </form>
  )
}

function PortalProfileForm({ account, slug, zones, onSave }: {
  account: Account; slug: string; zones: Zone[]; onSave: () => void
}) {
  const queryClient = useQueryClient()
  const saved = account.profile.data
  const [name, setName] = useState(saved?.name ?? '')
  const [phone, setPhone] = useState(sanitizeVePhone(saved?.phone ?? ''))
  const [document, setDocument] = useState(saved?.document ?? '')
  const [address, setAddress] = useState(saved?.address ?? '')
  const [zone, setZone] = useState(saved?.zone_id ?? '')
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: async (draft: PortalProfile) => {
      const { data, error } = await account.client.rpc('save_portal_customer_profile', {
        p_slug: slug, p_name: draft.name, p_phone: draft.phone, p_document: draft.document,
        p_address: draft.address, p_zone_id: draft.zone_id,
      })
      if (error) throw error
      return portalProfileSchema.parse(data)
    },
    onSuccess: (data) => {
      queryClient.setQueryData(account.key, data)
      onSave()
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (save.isPending) return
    const parsedName = personNameSchema.safeParse(name)
    const normalizedDocument = normalizeCustomerDocument(document)
    if (!parsedName.success || !vePhoneSchema.safeParse(phone).success || !normalizedDocument || address.trim().length < 5) {
      setError('Revisa el nombre, el celular, la cédula y la dirección.')
      return
    }
    setError(null)
    save.mutate({ name: parsedName.data, phone, document: normalizedDocument, address: address.trim(), zone_id: zone || null })
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <Field id="portal-profile-name" label="Nombre y apellido">
        <Input id="portal-profile-name" value={name} maxLength={80} autoComplete="name" onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field id="portal-profile-document" label="Cédula">
        <Input id="portal-profile-document" value={document} placeholder="V-12345678" autoComplete="off" onChange={(e) => setDocument(e.target.value)} />
      </Field>
      <Field id="portal-profile-phone" label="Celular">
        <Input id="portal-profile-phone" type="tel" value={phone} autoComplete="tel-national" onChange={(e) => setPhone(sanitizeVePhone(e.target.value))} />
      </Field>
      <Field id="portal-profile-address" label="Dirección habitual">
        <Input id="portal-profile-address" value={address} maxLength={300} autoComplete="street-address" onChange={(e) => setAddress(e.target.value)} />
      </Field>
      {zones.length > 0 && <Field id="portal-profile-zone" label="Zona de la dirección habitual">
        <Select id="portal-profile-zone" value={zone} onChange={(e) => setZone(e.target.value)}>
          <option value="">Sin zona guardada</option>
          {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        </Select>
      </Field>}
      {(error || save.isError) && <ErrorText>{error ?? toSpanishError(save.error)}</ErrorText>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending}>Guardar perfil</Button>
        {saved && <Button type="button" variant="outline" disabled={save.isPending} onClick={onSave}>Usar perfil guardado</Button>}
      </div>
    </form>
  )
}
