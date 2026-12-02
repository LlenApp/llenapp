// Downloads every file of the private "payment-proofs" bucket into a folder,
// so the daily backup includes them (a database dump only has their names).
//
// Usage: node scripts/backup-storage.mjs <output folder>
// Any failure exits with an error: an incomplete backup must never look fine.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const BUCKET = 'payment-proofs'
const PAGE = 1000
const out = process.argv[2]
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env

if (!out || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/backup-storage.mjs <folder>')
  process.exit(1)
}

const bucket = createClient(new URL(SUPABASE_URL).origin, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
}).storage.from(BUCKET)

async function listFiles(prefix) {
  const files = []
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await bucket.list(prefix, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } })
    if (error) throw new Error(`list "${prefix}": ${error.message}`)
    for (const entry of data) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name
      // Folders come without an id.
      if (entry.id === null) files.push(...(await listFiles(path)))
      else files.push(path)
    }
    if (data.length < PAGE) return files
  }
}

const files = await listFiles('')
mkdirSync(join(out, BUCKET), { recursive: true })
for (const path of files) {
  const { data, error } = await bucket.download(path)
  if (error) throw new Error(`download "${path}": ${error.message}`)
  const target = join(out, BUCKET, path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, Buffer.from(await data.arrayBuffer()))
}
console.log(`${files.length} files saved from ${BUCKET}`)
