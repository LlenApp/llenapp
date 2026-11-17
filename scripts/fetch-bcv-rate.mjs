// Daily job (GitHub Actions): reads the official BCV USD rate and loads it
// into Supabase for every active company. Requires the service role key as a
// GitHub secret; it never goes to the browser or the repository.
//
// Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/fetch-bcv-rate.mjs
import { parseBcv } from './bcv.mjs'

const BCV_URL = 'https://www.bcv.org.ve/'
const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!url || !key) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

async function fetchWithRetry(target, attempts = 3) {
  let lastError
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(target, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; rate-fetcher/1.0)' },
        signal: AbortSignal.timeout(30_000),
      })
      if (!res.ok) throw new Error(`BCV responded ${res.status}`)
      return await res.text()
    } catch (error) {
      lastError = error
      console.warn(`Attempt ${i} failed: ${error.message}`)
      await new Promise((r) => setTimeout(r, 5_000 * i))
    }
  }
  throw lastError
}

const html = await fetchWithRetry(BCV_URL)
const { rateDate, rate } = parseBcv(html)
console.log(`BCV rate ${rate} for ${rateDate}`)

const res = await fetch(`${url}/rest/v1/rpc/ingest_bcv_rate`, {
  method: 'POST',
  // New Supabase secret keys (sb_secret_...) go only in the apikey header;
  // legacy service_role JWTs also need the Authorization header.
  headers: {
    apikey: key,
    ...(key.startsWith('sb_') ? {} : { Authorization: `Bearer ${key}` }),
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ p_rate_date: rateDate, p_rate_ves: rate }),
})

if (!res.ok) {
  console.error(`Supabase error ${res.status}: ${await res.text()}`)
  process.exit(1)
}
console.log(`Loaded for ${await res.text()} companies`)
