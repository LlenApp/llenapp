// Generates LlenApp official brand icons (Brand Manual v1.0, Page 7):
// "Los dos tubos, sin texto" on Tinta (#14161A), Marfil (#F5F3EC) tube strokes,
// and Azul llenado (#2F7DFF) liquid (left tube ~76% full, right tube ~42% full).
// Also writes desktop/llenapp.ico for native Windows shortcuts.
import { mkdirSync, writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'

const TINTA = [20, 22, 26] // #14161A
const MARFIL = [245, 243, 236] // #F5F3EC
const AZUL = [47, 125, 255] // #2F7DFF

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body) >>> 0)
  return Buffer.concat([len, body, crc])
}

function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x + 0.5, y + 0.5)
      const o = y * (size * 4 + 1) + 1 + x * 4
      raw[o] = r
      raw[o + 1] = g
      raw[o + 2] = b
      raw[o + 3] = a
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** Signed distance to a vertical stadium/capsule centered at (cx, cy) with half-width r and vertical segment half-height hh. */
function capsuleSdf(x, y, cx, cy, r, hh) {
  const dx = Math.abs(x - cx)
  const dy = Math.max(Math.abs(y - cy) - hh, 0)
  return Math.hypot(dx, dy) - r
}

function mix(c1, c2, t) {
  const k = Math.max(0, Math.min(1, t))
  return [
    Math.round(c1[0] * (1 - k) + c2[0] * k),
    Math.round(c1[1] * (1 - k) + c2[1] * k),
    Math.round(c1[2] * (1 - k) + c2[2] * k),
  ]
}

function renderIcon(size, { maskable = false } = {}) {
  const cornerR = maskable ? 0 : size * 0.23
  const scale = maskable ? 0.78 : 1.0
  const cy = size * 0.5
  const tubeHalfW = size * 0.095 * scale
  const tubeHalfSeg = size * 0.205 * scale // total height = 2*(0.205 + 0.095) = 0.60 * size
  const strokeHalf = size * 0.024 * scale
  const gapCenter = size * 0.145 * scale
  const leftCx = size * 0.5 - gapCenter
  const rightCx = size * 0.5 + gapCenter

  const innerTop = cy - tubeHalfSeg - (tubeHalfW - strokeHalf)
  const innerBot = cy + tubeHalfSeg + (tubeHalfW - strokeHalf)
  const innerH = innerBot - innerTop
  const leftLiquidY = innerBot - innerH * 0.76 // L mayúscula casi llena
  const rightLiquidY = innerBot - innerH * 0.42 // l minúscula a medio llenar

  return png(size, (x, y) => {
    if (cornerR > 0) {
      const dx = Math.max(cornerR - x, 0, x - (size - cornerR))
      const dy = Math.max(cornerR - y, 0, y - (size - cornerR))
      const dBg = Math.hypot(dx, dy) - cornerR
      if (dBg > 0.5) return [0, 0, 0, 0]
    }

    let color = TINTA

    for (const [cx, liqY] of [
      [leftCx, leftLiquidY],
      [rightCx, rightLiquidY],
    ]) {
      const d = capsuleSdf(x, y, cx, cy, tubeHalfW, tubeHalfSeg)
      const innerEdge = -strokeHalf
      const outerEdge = strokeHalf

      if (d < innerEdge + 0.7) {
        const insideBg = y >= liqY ? AZUL : TINTA
        color = insideBg
      }
      if (d >= innerEdge - 0.6 && d <= outerEdge + 0.6) {
        // Anti-aliased Marfil stroke
        const tIn = (d - (innerEdge - 0.6)) / 1.2
        const tOut = ((outerEdge + 0.6) - d) / 1.2
        const alpha = Math.min(Math.max(0, Math.min(1, tIn)), Math.max(0, Math.min(1, tOut)))
        const base = d < 0 && y >= liqY ? AZUL : TINTA
        color = mix(base, MARFIL, alpha)
      }
    }

    if (cornerR > 0) {
      const dx = Math.max(cornerR - x, 0, x - (size - cornerR))
      const dy = Math.max(cornerR - y, 0, y - (size - cornerR))
      const dBg = Math.hypot(dx, dy) - cornerR
      if (dBg > -0.5) {
        const a = Math.round(255 * Math.max(0, Math.min(1, 0.5 - dBg)))
        return [...color, a]
      }
    }

    return [...color, 255]
  })
}

/** Builds a valid multi-resolution Windows .ico file containing 32x32 and 256x256 PNGs. */
function buildIco(pngBuffers) {
  const count = pngBuffers.length
  const header = Buffer.alloc(6 + count * 16)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2) // 1 = ICO
  header.writeUInt16LE(count, 4)

  let offset = header.length
  pngBuffers.forEach(({ size, buf }, idx) => {
    const pos = 6 + idx * 16
    header[pos] = size >= 256 ? 0 : size
    header[pos + 1] = size >= 256 ? 0 : size
    header[pos + 2] = 0
    header[pos + 3] = 0
    header.writeUInt16LE(1, pos + 4)
    header.writeUInt16LE(32, pos + 6)
    header.writeUInt32LE(buf.length, pos + 8)
    header.writeUInt32LE(offset, pos + 12)
    offset += buf.length
  })

  return Buffer.concat([header, ...pngBuffers.map((p) => p.buf)])
}

writeFileSync('public/icon-192.png', renderIcon(192, { maskable: false }))
writeFileSync('public/icon-512.png', renderIcon(512, { maskable: false }))
writeFileSync('public/icon-maskable-512.png', renderIcon(512, { maskable: true }))

mkdirSync('desktop', { recursive: true })
const ico = buildIco([
  { size: 32, buf: renderIcon(32, { maskable: false }) },
  { size: 64, buf: renderIcon(64, { maskable: false }) },
  { size: 256, buf: renderIcon(256, { maskable: false }) },
])
writeFileSync('desktop/llenapp.ico', ico)
writeFileSync('public/favicon.ico', ico)
console.log('Official LlenApp PNG + ICO icons written to public/ and desktop/')
