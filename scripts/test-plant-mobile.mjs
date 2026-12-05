import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const { API_URL, ANON_KEY, SERVICE_ROLE_KEY } = JSON.parse(
  execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8' }),
)
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(API_URL).hostname))
const admin = createClient(API_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const { chromium } = await import(pathToFileURL(resolve(
  process.env.CONTROL_PLAYWRIGHT_ROOT, 'node_modules/playwright/index.mjs',
)).href)
const mainUrl = 'http://127.0.0.1:5173'
const fixture = { tenant: randomUUID(), product: randomUUID(), customer: randomUUID(), order: randomUUID() }
const accounts = []
const sql = (command) => execFileSync('docker', ['exec', 'supabase_db_agua-erp', 'psql', '-XqAt', '-v', 'ON_ERROR_STOP=1',
  '-U', 'postgres', '-d', 'postgres', '-c', command], { encoding: 'utf8' }).trim()

async function account() {
  const email = randomUUID() + '@fixture.test'
  const password = randomUUID()
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  assert.ifError(error)
  const credentials = { email, password, id: data.user.id }
  assert.match(credentials.id, /^[0-9a-f-]{36}$/i)
  accounts.push(credentials)
  return credentials
}

async function signIn(browser, credentials, path) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  await page.goto(mainUrl + '/login')
  await page.locator('#email').fill(credentials.email)
  await page.locator('#password').fill(credentials.password)
  await Promise.all([
    page.waitForURL(url => url.pathname !== '/login'),
    page.getByRole('button', { name: 'Entrar al sistema' }).click(),
  ])
  await page.goto(mainUrl + path)
  return page
}

async function clickRpc(page, button, rpc) {
  const [response] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith('/rest/v1/rpc/' + rpc) && res.request().method() === 'POST'),
    button.click(),
  ])
  assert.ok(response.ok(), rpc + ' returned ' + response.status() + ': ' + await response.text())
}

async function openShift(page) {
  await page.locator('#open-usd').fill('0')
  await page.locator('#open-ves').fill('0')
  await clickRpc(page, page.getByRole('button', { name: 'Abrir turno', exact: true }), 'open_shift')
}

async function closeShift(page) {
  await page.getByRole('button', { name: 'Cerrar turno', exact: true }).click()
  const modal = page.getByRole('dialog', { name: 'Cerrar turno' })
  for (const key of ['cashUsd', 'cashVes', 'card', 'mobile', 'usdt']) {
    await modal.locator('#c-' + key).fill(key === 'cashUsd' ? '1' : '0')
  }
  await clickRpc(page, modal.getByRole('button', { name: 'Cerrar turno', exact: true }), 'close_shift')
}

async function payCash(page, rpc) {
  await page.getByRole('button', { name: /Efectivo \$/ }).click()
  await clickRpc(page, page.getByRole('button', { name: 'Confirmar venta' }), rpc)
}

let server
let browser
try {
  const cashier = await account()
  const driver = await account()
  const { tenant, product, customer, order } = fixture
  sql(`
    begin;
    insert into public.tenants (id, name, slug)
      values ('${tenant}', 'Mobile fixture', 'mobile-${tenant.slice(0, 12)}');
    insert into public.tenant_members (tenant_id, user_id, role, can_dispatch) values
      ('${tenant}', '${cashier.id}', 'seller', false), ('${tenant}', '${driver.id}', 'seller', true);
    insert into public.tenant_modules (tenant_id, module_code)
      select '${tenant}', code from public.modules where code in ('core', 'pos', 'cash', 'delivery', 'web_orders', 'customers');
    insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source)
      values ('${tenant}', private.tenant_today('${tenant}'), 100, 'bcv');
    insert into public.products (id, tenant_id, name, price_usd, stock_mode)
      values ('${product}', '${tenant}', 'Recarga prueba', 1, 'none');
    insert into public.customers (id, tenant_id, name, phone, address)
      values ('${customer}', '${tenant}', 'Cliente de prueba', '584120000001', 'Dirección de prueba');
    insert into public.orders (id, tenant_id, number, status, channel, customer_id, contact_name,
                               phone, address, delivery_date, total_usd, driver_id, confirmed_at)
      values ('${order}', '${tenant}', 1, 'confirmed', 'web', '${customer}', 'Cliente de prueba', '584120000001',
              'Dirección de prueba', private.tenant_today('${tenant}'), 1, '${driver.id}', now());
    insert into public.order_items (order_id, tenant_id, product_id, product_name, qty, unit_price_usd)
      values ('${order}', '${tenant}', '${product}', 'Recarga prueba', 1, 1);
    commit;
  `)
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--strictPort'], {
    stdio: 'inherit',
    env: { ...process.env, VITE_SUPABASE_URL: API_URL, VITE_SUPABASE_ANON_KEY: ANON_KEY },
  })
  const deadline = Date.now() + 30000
  while (!(await fetch(mainUrl, { signal: AbortSignal.timeout(1500) }).then(r => r.ok, () => false))) {
    assert.ok(server.exitCode === null && Date.now() < deadline, 'POS did not start')
    await delay(200)
  }
  browser = await chromium.launch()
  const pos = await signIn(browser, cashier, '/pos')
  await openShift(pos)
  await pos.getByRole('button', { name: /Recarga prueba/ }).click()
  await pos.getByRole('button', { name: /^Cobrar/ }).click()
  await payCash(pos, 'create_sale')
  await closeShift(pos)
  console.log('Mobile POS: cashier opened, sold and closed the shift')

  const reparto = await signIn(browser, driver, '/reparto')
  await openShift(reparto)
  await clickRpc(reparto, reparto.getByRole('button', { name: 'Salir a entregar' }), 'update_order')
  await reparto.getByRole('button', { name: 'Entregar y cobrar' }).click()
  await reparto.getByRole('button', { name: /^Cobrar/ }).click()
  await payCash(reparto, 'deliver_order')
  const delivery = reparto.getByRole('dialog')
  await delivery.getByText(/Entrega registrada/).waitFor()
  await delivery.getByRole('button', { name: 'Listo', exact: true }).click()
  await closeShift(reparto)
  assert.equal(sql("select status || '|' || (sale_id is not null) from public.orders where id = '" + order + "'"),
    'delivered|true')
  assert.equal(sql("select count(*) || '|' || sum(total_usd) from public.sales where tenant_id = '" + tenant + "'"), '2|2.00')
  for (const operator of [cashier, driver]) {
    assert.equal(sql(`
      select count(*) from public.cash_shifts
      where tenant_id = '${tenant}' and opened_by = '${operator.id}'
        and status = 'closed' and counted_cash_usd = 1 and expected_cash_usd = 1
    `), '1', 'The operator must have one closed and reconciled shift')
  }
  console.log('Mobile delivery: driver dispatched, collected and closed a separately reconciled shift')
} finally {
  try { await browser?.close() } finally { server?.kill() }
  // The CI project is discarded. Finance fixtures intentionally retain their actor references until then.
}
