import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '@/auth/context'
import { Select } from '@/components/Field'

/** Shown only to people in more than one company (or platform admins). */
export function TenantSwitcher() {
  const { user, membership, setActiveTenant } = useAuth()
  const navigate = useNavigate()
  const onPlatform = useLocation().pathname.startsWith('/plataforma')
  const memberships = user?.memberships ?? []
  if (memberships.length < 2 && !user?.is_platform_admin) return null

  return (
    <Select
      aria-label="Empresa"
      className="h-8 text-xs"
      value={onPlatform || !membership ? '__platform' : membership.tenant_id}
      onChange={(e) => {
        if (e.target.value === '__platform') return navigate('/plataforma')
        setActiveTenant(e.target.value)
        navigate('/')
      }}
    >
      {memberships.map((m) => (
        <option key={m.tenant_id} value={m.tenant_id}>{m.tenant_name}</option>
      ))}
      {user?.is_platform_admin && <option value="__platform">Plataforma (superadmin)</option>}
    </Select>
  )
}
