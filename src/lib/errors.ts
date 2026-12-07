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
  P0002: 'El registro no existe.',
  PGRST301: 'Tu sesión expiró. Vuelve a entrar.',
}

const NETWORK_MESSAGE = 'No hay conexión con el servidor. Revisa tu internet.'

/** True when the client did not receive a response (no internet, DNS, timeout). */
export function isNetworkError(error: unknown) {
  if (!error) return false
  const e = error as MaybeError
  // Chrome: "Failed to fetch"; Firefox: "NetworkError…"; Safari: "Load failed".
  return (
    /failed to fetch|networkerror|load failed|network request failed/i.test(e.message ?? '') ||
    // Our own time limits (AbortSignal.timeout): the answer never arrived.
    /^(AbortError|TimeoutError)\b/.test(e.message ?? '') ||
    e.name === 'AbortError' ||
    e.name === 'TimeoutError' ||
    e.name === 'TypeError' ||
    e.name === 'AuthRetryableFetchError' ||
    e.status === 0
  )
}

export function toSpanishError(error: unknown): string {
  if (!error) return 'Ocurrió un error inesperado.'
  const e = error as MaybeError

  if (isNetworkError(e)) return NETWORK_MESSAGE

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
