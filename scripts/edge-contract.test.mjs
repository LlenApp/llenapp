// The Edge Functions call SQL functions by argument NAME, and nothing type-checks
// them. This test reads the migrations and fails when a call does not match.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const MIGRATIONS = 'supabase/migrations'
const FUNCTIONS = 'supabase/functions'

/** Latest signature of each public function: name -> { all, required }. */
function readSignatures() {
  const out = new Map()
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8')
    for (const m of sql.matchAll(/create (?:or replace )?function public\.(\w+)\(([\s\S]*?)\)\s*returns/gi)) {
      const all = []
      const required = []
      for (const raw of m[2].split(',')) {
        const arg = raw.trim()
        if (!arg) continue
        const name = arg.split(/\s+/)[0]
        all.push(name)
        if (!/\bdefault\b/i.test(arg)) required.push(name)
      }
      out.set(m[1], { all, required })
    }
  }
  return out
}

/** Every `.rpc('name', { ... })` call written in the Edge Functions. */
function readCalls() {
  const calls = []
  for (const dir of readdirSync(FUNCTIONS, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const code = readFileSync(join(FUNCTIONS, dir.name, 'index.ts'), 'utf8')
    for (const m of code.matchAll(/\.rpc\(\s*'(\w+)'\s*(?:,\s*\{([\s\S]*?)\}\s*)?\)/g)) {
      const keys = [...(m[2] ?? '').matchAll(/(?:^|[{,])\s*(\w+)\s*:/g)].map((k) => k[1])
      calls.push({ label: `${dir.name} -> ${m[1]}`, name: m[1], keys })
    }
  }
  return calls
}

describe('Edge Functions match the SQL functions they call', () => {
  const signatures = readSignatures()
  const calls = readCalls()

  it('finds the calls', () => {
    expect(calls.length).toBeGreaterThanOrEqual(10)
  })

  it.each(calls)('$label', ({ name, keys }) => {
    const signature = signatures.get(name)
    expect(signature, `SQL function ${name} does not exist`).toBeDefined()
    expect(keys.filter((k) => !signature.all.includes(k)), 'unknown arguments').toEqual([])
    expect(signature.required.filter((k) => !keys.includes(k)), 'missing arguments').toEqual([])
  })
})
