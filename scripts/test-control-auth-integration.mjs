import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8' }))
const { API_URL, ANON_KEY, SERVICE_ROLE_KEY } = status
assert.ok(API_URL && ANON_KEY && SERVICE_ROLE_KEY, 'Expected local Supabase service configuration')
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(API_URL).hostname), 'Use only the local integration stack')

const sessionOptions = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(API_URL, SERVICE_ROLE_KEY, sessionOptions)
const client = createClient(API_URL, ANON_KEY, sessionOptions)
const email = 'control-' + randomUUID() + '@fixture.test'
const password = randomUUID()
const { data: account, error: createError } = await admin.auth.admin.createUser({
  email, password, email_confirm: true,
})
assert.ifError(createError)
const id = account.user.id
assert.match(id, /^[0-9a-f-]{36}$/i)

function operatorMembership(enabled) {
  const sql = enabled
    ? "insert into private.control_operators (user_id) values ('" + id + "')"
    : "delete from private.control_operators where user_id = '" + id + "'"
  execFileSync('docker', ['exec', 'supabase_db_agua-erp', 'psql', '-Xq', '-v', 'ON_ERROR_STOP=1',
    '-U', 'postgres', '-d', 'postgres', '-c', sql], { stdio: 'inherit' })
}

function totp(secret) {
  const bits = [...secret.toUpperCase().replace(/=+$/, '')].map((symbol) => {
    const digit = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(symbol)
    assert.ok(digit >= 0, 'Invalid Base32 symbol')
    return digit.toString(2).padStart(5, '0')
  }).join('')
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const digest = createHmac('sha1', key).update(counter).digest()
  const offset = digest.at(-1) & 15
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0')
}

async function assertAccess(token, expected, label) {
  const headers = { apikey: ANON_KEY, 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const response = await fetch(API_URL + '/functions/v1/control', {
    method: 'POST', headers, body: JSON.stringify({ action: 'overview' }),
  })
  const data = await response.json()
  assert.equal(response.status, expected, label + ': ' + (data.error ?? 'unexpected status'))
  if (expected === 200) assert.ok(Array.isArray(data.tenants) && Array.isArray(data.modules), label)
  console.log(label + ': ' + response.status)
}

try {
  const login = await client.auth.signInWithPassword({ email, password })
  assert.ifError(login.error)
  await assertAccess(null, 401, 'Anonymous request')
  operatorMembership(true)
  await assertAccess(login.data.session.access_token, 403, 'Operator before MFA')
  operatorMembership(false)

  const enrolled = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'CI fixture' })
  assert.ifError(enrolled.error)
  const verified = await client.auth.mfa.challengeAndVerify({
    factorId: enrolled.data.id, code: totp(enrolled.data.totp.secret),
  })
  assert.ifError(verified.error)
  const token = verified.data.access_token
  await assertAccess(token, 403, 'MFA session without operator membership')
  operatorMembership(true)
  await assertAccess(token, 200, 'Authorized operator with MFA')
  operatorMembership(false)
  await assertAccess(token, 403, 'Same MFA session after membership removal')
} finally {
  operatorMembership(false)
  const { error } = await admin.auth.admin.deleteUser(id)
  assert.ifError(error)
}
