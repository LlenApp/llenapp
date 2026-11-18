import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Two screens that define a query with the same key share the cache. If they
// return different shapes, one of them crashes (this happened with
// "reminders": a number on the dashboard, a list on the customers page).
// Rule: each key name is defined by exactly one useQuery in the code base;
// other screens import that hook.

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return files(path)
    return /\.(ts|tsx)$/.test(name) && !name.endsWith('.test.ts') ? [path] : []
  })
}

describe('react-query keys', () => {
  it('each query key is defined in only one place', () => {
    const owners = new Map<string, string[]>()
    for (const file of files(join(__dirname, '..'))) {
      const source = readFileSync(file, 'utf8')
      for (const match of source.matchAll(/useQuery\(\{\s*queryKey:\s*\[\s*'([\w-]+)'/g)) {
        owners.set(match[1], [...(owners.get(match[1]) ?? []), file.replace(/.*src[\\/]/, 'src/')])
      }
    }
    const duplicated = [...owners].filter(([, where]) => where.length > 1)
    expect(duplicated).toEqual([])
  })
})
