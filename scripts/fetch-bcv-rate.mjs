// Daily job (GitHub Actions): reads the official BCV USD rate and loads it
// into Supabase for every active company. Requires the service role key as a
// GitHub secret; it never goes to the browser or the repository.
//
// Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/fetch-bcv-rate.mjs
//        node scripts/fetch-bcv-rate.mjs --dry-run     (only prints the rate)
import { X509Certificate } from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import tls from 'node:tls'
import { parseBcv } from './bcv.mjs'

const BCV_HOST = 'www.bcv.org.ve'
const dryRun = process.argv.includes('--dry-run')
const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!dryRun && (!url || !key)) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

function request(target, options = {}) {
  const lib = target.startsWith('https:') ? https : http
  return new Promise((resolve, reject) => {
    const req = lib.get(target, { timeout: 30_000, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; rate-fetcher/1.0)' }, ...options }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks) }))
    })
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', reject)
  })
}

/**
 * The BCV server sends the wrong intermediate certificate, so a strict TLS
 * client cannot build the chain. Browsers fix this with "AIA fetching": they
 * download the issuer named in the site's own certificate. We do the same.
 * The unverified handshake below is used ONLY to read that public URL; the
 * real request is then fully verified against the system root CAs.
 */
async function missingIntermediate() {
  const leaf = await new Promise((resolve, reject) => {
    const socket = tls.connect({ host: BCV_HOST, port: 443, servername: BCV_HOST, rejectUnauthorized: false }, () => {
      const cert = socket.getPeerX509Certificate()
      socket.end()
      cert ? resolve(cert) : reject(new Error('No certificate from BCV'))
    })
    socket.setTimeout(30_000, () => socket.destroy(new Error('timeout')))
    socket.on('error', reject)
  })

  const issuerUrl = /CA Issuers - URI:(\S+)/.exec(leaf.infoAccess ?? '')?.[1]
  if (!issuerUrl) throw new Error('BCV certificate has no issuer URL')

  const { status, body } = await request(issuerUrl)
  if (status !== 200) throw new Error(`Issuer download failed: ${status}`)

  const issuer = new X509Certificate(body)
  if (!issuer.ca || !leaf.checkIssued(issuer) || !leaf.verify(issuer.publicKey)) {
    throw new Error('Downloaded issuer does not match the BCV certificate')
  }
  console.log(`Using intermediate: ${issuer.subject.replace(/\n/g, ', ')}`)
  return issuer.toString()
}

async function fetchBcvPage() {
  let ca
  let lastError
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const options = ca ? { ca: [...tls.rootCertificates, ca] } : {}
      const { status, body } = await request(`https://${BCV_HOST}/`, options)
      if (status !== 200) throw new Error(`BCV responded ${status}`)
      return body.toString('utf8')
    } catch (error) {
      lastError = error
      console.warn(`Attempt ${attempt} failed: ${error.message}`)
      if (!ca && /verify|certificate/i.test(error.message)) {
        ca = await missingIntermediate()
        continue // retry right away with the completed chain
      }
      await new Promise((r) => setTimeout(r, 5_000 * attempt))
    }
  }
  throw lastError
}

const html = await fetchBcvPage()
const { rateDate, rate } = parseBcv(html)
console.log(`BCV rate ${rate} for ${rateDate}`)

if (dryRun) process.exit(0)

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
