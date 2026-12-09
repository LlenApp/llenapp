import { ChevronDown } from 'lucide-react'

export function PortalPrivacyNotice() {
  return (
    <details className="group rounded-lg border bg-background/50 text-sm text-muted-foreground">
      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 font-medium text-foreground [&::-webkit-details-marker]:hidden">
        Aviso de privacidad
        <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-2 border-t px-3 py-3 leading-relaxed">
        <p>La planta usa tu nombre, celular y dirección para coordinar y atender tu pedido. Si reportas un pago, recibe la referencia y el comprobante que adjuntes.</p>
        <p>Si creas un perfil, LlenApp verifica tu correo y guarda tu cédula y dirección para identificarte y facilitar tus próximos pedidos. Como invitado, puedes quitar los datos guardados en este dispositivo con el botón «Limpiar».</p>
        <p>Para consultar, corregir o solicitar la eliminación de tus datos, comunícate con la planta o escribe a <a className="underline underline-offset-2" href="mailto:ayuda@llenapp.com">ayuda@llenapp.com</a>.</p>
      </div>
    </details>
  )
}
