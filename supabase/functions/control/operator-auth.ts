type VerifyUser = (token: string) => Promise<string | null>
type IsOperator = (id: string) => Promise<boolean>

export async function authorizeOperator(
  authorization: string | null, verifyUser: VerifyUser, isOperator: IsOperator,
): Promise<200 | 401 | 403> {
  const token = authorization?.match(/^Bearer ([^\s]+)$/i)?.[1]
  if (!token) return 401
  const userId = await verifyUser(token)
  if (!userId) return 401
  try {
    // Only inspect claims after Auth verifies this same token.
    const payload = token.split('.')[1]
    const claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    if (claims.sub !== userId || claims.aal !== 'aal2') return 403
  } catch {
    return 401
  }
  return await isOperator(userId) ? 200 : 403
}
