import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { spawn, execFileSync } from 'node:child_process'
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

function operatorMembership(enabled, target = id) {
  assert.match(target, /^[0-9a-f-]{36}$/i)
  const sql = enabled
    ? "insert into private.control_operators (user_id) values ('" + target + "')"
    : "delete from private.control_operators where user_id = '" + target + "'"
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

async function assertAccess(token, expected, label, body = { action: 'overview' }) {
  const headers = { apikey: ANON_KEY, 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const response = await fetch(API_URL + '/functions/v1/control', {
    method: 'POST', headers, body: JSON.stringify(body),
  })
  const data = await response.json()
  assert.equal(response.status, expected, label + ': ' + (data.error ?? 'unexpected status'))
  if (expected === 200) assert.ok(Array.isArray(data.tenants) && Array.isArray(data.modules), label)
  console.log(label + ': ' + response.status)
}

async function verifyBrowserLogin(secret, credentials = { email, password }) {
  const root = process.env.CONTROL_PLAYWRIGHT_ROOT
  assert.ok(root, 'Expected the path of the CI browser test installation')
  const { chromium } = await import(pathToFileURL(resolve(root, 'node_modules/playwright/index.mjs')).href)
  const controlUrl = 'http://127.0.0.1:5174'
  const server = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js', '--config', 'vite.control.config.ts', '--host', '127.0.0.1', '--strictPort',
  ], {
    stdio: 'inherit',
    env: { ...process.env, VITE_SUPABASE_URL: API_URL, VITE_SUPABASE_ANON_KEY: ANON_KEY },
  })
  let browser
  try {
    const deadline = Date.now() + 30000
    while (!(await fetch(controlUrl, { signal: AbortSignal.timeout(1500) }).then(r => r.ok, () => false))) {
      assert.ok(server.exitCode === null && Date.now() < deadline, 'Control did not start on its loopback port')
      await delay(200)
    }
    browser = await chromium.launch()
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    await page.goto(controlUrl)
    await page.getByLabel('Correo', { exact: true }).fill(credentials.email)
    await page.getByLabel('Contraseña', { exact: true }).fill(credentials.password)
    await page.getByRole('button', { name: 'Entrar al control' }).click()
    const field = page.getByLabel('Código de autenticación')
    await field.waitFor()
    if (secret) {
      // Use a new time window after the API test consumed the preceding code.
      await delay(30000 - Date.now() % 30000 + 1000)
    } else {
      await page.getByAltText('Código QR para el autenticador').waitFor()
      await page.getByText('Introducir clave manualmente', { exact: true }).click()
      secret = await page.locator('details code').innerText()
      console.log('Chromium: first-time operator generated a TOTP factor')
    }
    await field.fill(totp(secret))
    await page.getByRole('button', { name: 'Entrar al control' }).click()
    await page.getByRole('button', { name: /^Empresas/ }).waitFor()
    await page.getByRole('button', { name: 'Auditoría', exact: true }).click()
    await page.getByRole('heading', { name: 'Auditoría de Control' }).waitFor()
    await page.getByText('Reiniciar empresa', { exact: true }).waitFor()
    await page.getByText('Eliminar empresa', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Salir', exact: true }).click()
    await page.getByLabel('Correo', { exact: true }).waitFor()
    console.log('Chromium at 390px: operator completed password, TOTP, dashboard and sign-out')
  } finally {
    try { await browser?.close() } finally { server.kill() }
  }
}

try {
  const login = await client.auth.signInWithPassword({ email, password })
  assert.ifError(login.error)
  await assertAccess(null, 401, 'Anonymous request')
  operatorMembership(true)
  await assertAccess(login.data.session.access_token, 403, 'Operator before MFA')
  const canEnroll = await client.rpc('control_can_enroll_totp')
  assert.ifError(canEnroll.error)
  assert.equal(canEnroll.data, true, 'Operator can configure TOTP before having an AAL2 session')
  operatorMembership(false)

  const blockedEnroll = await client.rpc('control_can_enroll_totp')
  assert.ifError(blockedEnroll.error)
  assert.equal(blockedEnroll.data, false, 'Unlisted account cannot use Control enrollment')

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
  const tenant = randomUUID()
  const slug = 'audit-' + tenant.slice(0, 12)
  const psql = (sql) => execFileSync('docker', ['exec', 'supabase_db_agua-erp', 'psql', '-XqAt',
    '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres', '-c', sql], { encoding: 'utf8' }).trim()
  psql("insert into public.tenants (id, name, slug) values ('" + tenant + "', 'Audit fixture', '" + slug + "')")
  const wrongTarget = { tenant_id: tenant, confirm_slug: 'wrong-slug' }
  await assertAccess(token, 400, 'Wrong slug blocks reset', { ...wrongTarget, action: 'reset_tenant' })
  await assertAccess(token, 400, 'Wrong slug blocks deletion', { ...wrongTarget, action: 'delete_tenant' })
  assert.equal(psql("select count(*) from public.tenants where id = '" + tenant + "'"), '1')
  assert.equal(psql("select count(*) from private.control_operator_actions where operator_id = '" + id +
    "' and tenant_id = '" + tenant + "' and http_status = 400 and finished_at is not null"), '2')
  console.log('Privileged safeguard: incorrect slug rejected and both attempts attributed')
  await verifyBrowserLogin(enrolled.data.totp.secret)
  const freshCredentials = { email: 'first-operator-' + randomUUID() + '@fixture.test', password: randomUUID() }
  const fresh = await admin.auth.admin.createUser({ ...freshCredentials, email_confirm: true })
  assert.ifError(fresh.error)
  try {
    operatorMembership(true, fresh.data.user.id)
    await verifyBrowserLogin(null, freshCredentials)
  } finally {
    operatorMembership(false, fresh.data.user.id)
    const removed = await admin.auth.admin.deleteUser(fresh.data.user.id)
    assert.ifError(removed.error)
  }
  operatorMembership(false)
  await assertAccess(token, 403, 'Same MFA session after membership removal')
} finally {
  operatorMembership(false)
  const { error } = await admin.auth.admin.deleteUser(id)
  assert.ifError(error)
}
