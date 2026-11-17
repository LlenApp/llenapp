/**
 * Turns any error (Supabase auth, PostgREST, network) into clear Spanish
 * for the person using the app. Our own SQL functions already raise
 * messages in Spanish, so those pass through unchanged.
 */
type MaybeError = { message?: string; code?: string; status?: number; name?: string }

const AUTH_MESSAGES: Record<string, string> = {
  invalid_credentials: 'Correo o contraseña incorrectos.',
  email_not_confirmed: 'Tu correo aún no está confirmado.',
  user_banned: 'Tu usuario está bloqueado. Habla con el dueño de la empresa.',
  over_request_rate_limit: 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.',
  signup_disabled: 'El registro está cerrado. Pide acceso al dueño de la empresa.',
}

const PG_MESSAGES: Record<string, string> = {
  '42501': 'No tienes permiso para hacer esto.',
  '23505': 'Ya existe un registro con esos datos.',
  '23503': 'El registro relacionado no existe.',
  '23514': 'Algún dato no es válido.',
  PGRST301: 'Tu sesión expiró. Vuelve a entrar.',
}

export function toSpanishError(error: unknown): string {
  if (!error) return 'Ocurrió un error inesperado.'
  const e = error as MaybeError

  if (e.name === 'TypeError' || e.message === 'Failed to fetch' || e.status === 0) {
    return 'No hay conexión con el servidor. Revisa tu internet.'
  }

  if (e.code && AUTH_MESSAGES[e.code]) return AUTH_MESSAGES[e.code]

  if (e.code && PG_MESSAGES[e.code]) {
    // Our RPCs raise their own Spanish message; prefer it over the generic one.
    const ownMessage = e.message && !/^(permission denied|duplicate key|new row|insert or update)/i.test(e.message)
    return ownMessage ? e.message! : PG_MESSAGES[e.code]
  }

  // Unknown error: keep the details in the console and show a short code so
  // support can tell what happened from a screenshot.
  console.error('Unhandled error', error)
  const detail = [e.name, e.code, e.status].filter((x) => x !== undefined && x !== '').join(' · ')
  return `Ocurrió un error inesperado${detail ? ` (${detail})` : ''}. Si se repite, avisa al soporte.`
}
