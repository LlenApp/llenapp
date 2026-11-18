import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ErrorText, Field } from '@/components/Field'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'

/** Lets the signed-in person replace their (temporary) password. */
export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (password.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.')
    if (password !== repeat) return setError('Las dos contraseñas no coinciden.')
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cambiar contraseña</DialogTitle>
          <DialogDescription>Usa una contraseña que no uses en otros sitios. Guárdala en tu gestor de contraseñas.</DialogDescription>
        </DialogHeader>
        {save.isSuccess ? (
          <div className="space-y-4">
            <p className="text-sm">Contraseña cambiada.</p>
            <div className="flex justify-end"><Button onClick={onClose}>Listo</Button></div>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-3">
            <Field id="np-1" label="Nueva contraseña">
              <Input id="np-1" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
            </Field>
            <Field id="np-2" label="Repítela">
              <Input id="np-2" type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
            </Field>
            <ErrorText>{error ?? (save.isError ? toSpanishError(save.error) : null)}</ErrorText>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
                Guardar
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
