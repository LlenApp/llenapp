import { useNavigate } from 'react-router'
import { useAuth } from '@/auth/context'
import { Select } from '@/components/Field'

/** Shown only to people who belong to more than one company. */
export function TenantSwitcher() {
  const { user, membership, setActiveTenant } = useAuth()
  const navigate = useNavigate()
  const memberships = user?.memberships ?? []
  if (memberships.length < 2 || !membership) return null

  return (
    <Select
      aria-label="Empresa"
      className="h-8 text-xs"
      value={membership.tenant_id}
      onChange={(e) => {
        setActiveTenant(e.target.value)
        navigate('/')
      }}
    >
      {memberships.map((m) => (
        <option key={m.tenant_id} value={m.tenant_id}>{m.tenant_name}</option>
      ))}
    </Select>
  )
}
