// Applies pending migrations to the linked Supabase project through the
// Supabase API (no database password, no direct connection).
//
// Why: the direct database host is IPv6-only and many connections in
// Venezuela have no IPv6, so `supabase db push` cannot connect.
//
// Each migration runs inside its own transaction together with its row in
// supabase_migrations.schema_migrations: it applies completely or not at all.
//
// Usage: node scripts/db-push-api.mjs            (lists pending, asks to confirm)
//        node scripts/db-push-api.mjs --yes      (applies without asking)
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'

// Run the project's Supabase CLI with Node directly (no shell), so SQL with
// spaces and quotes reaches the CLI exactly as written.
const cli = 'node_modules/supabase/dist/supabase.js'
const run = (args) =>
  execFileSync(process.execPath, [cli, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

function remoteQuery(sql, { write = false } = {}) {
  const out = run(['db', 'query', '--remote', write ? '--yes' : '--read-only', '-o', 'json', sql])
  return JSON.parse(out.slice(out.indexOf('{'))).rows ?? []
}

const applied = new Set(
  (() => {
    const exists = remoteQuery("select to_regclass('supabase_migrations.schema_migrations') is not null as ok")
    if (!exists[0]?.ok) return [] // brand-new project: nothing applied yet
    // Any other failure must stop the script, never be read as "nothing applied".
    return remoteQuery('select version from supabase_migrations.schema_migrations').map((r) => r.version)
  })(),
)

const files = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort()
const pending = files.filter((f) => !applied.has(f.split('_')[0]))

if (pending.length === 0) {
  console.log('No hay migraciones pendientes.')
  process.exit(0)
}

console.log('Migraciones pendientes:')
for (const f of pending) console.log(`  - ${f}`)

if (!process.argv.includes('--yes')) {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question('¿Aplicarlas en el proyecto de producción? (s/N) ')
  rl.close()
  if (!/^s/i.test(answer.trim())) {
    console.log('Cancelado. No se cambió nada.')
    process.exit(0)
  }
}

const dir = mkdtempSync(join(tmpdir(), 'migrations-'))
try {
  for (const f of pending) {
    const [version, ...rest] = f.replace(/\.sql$/, '').split('_')
    const name = rest.join('_')
    const body = readFileSync(join('supabase/migrations', f), 'utf8')
    const wrapped = [
      'begin;',
      'create schema if not exists supabase_migrations;',
      'create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);',
      body,
      `insert into supabase_migrations.schema_migrations (version, name, statements) values ('${version}', '${name}', '{}');`,
      'commit;',
    ].join('\n')
    const file = join(dir, f)
    writeFileSync(file, wrapped)
    process.stdout.write(`Aplicando ${f}... `)
    run(['db', 'query', '--remote', '--yes', '-f', file])
    console.log('listo')
  }
} catch (error) {
  console.error('\nFalló. Esa migración no quedó aplicada (se revirtió completa).')
  console.error(error.stderr?.toString() || error.message)
  process.exitCode = 1
} finally {
  rmSync(dir, { recursive: true, force: true })
}
