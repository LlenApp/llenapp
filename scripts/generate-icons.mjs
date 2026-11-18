// Generates the PWA icons (public/icon-192.png, public/icon-512.png,
// public/icon-maskable-512.png) without extra dependencies: a teal rounded
// square with a white water drop, rasterized pixel by pixel.
// Usage: node scripts/generate-icons.mjs
import { writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'

const TEAL = [0x24, 0x50, 0xe6] // primary #2450E6
const WHITE = [0xff, 0xff, 0xff]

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
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// Drop: circle at the bottom joined by tangent lines to a tip at the top.
function inDrop(x, y, cx, cy, r) {
  if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) return true
  const tipY = cy - r * 2.2
  const d = cy - tipY
  // Straight sides tangent to the circle, cut exactly at the tangent point.
  const tangentY = tipY + (d * d - r * r) / d
  if (y < tipY || y > tangentY) return false
  const half = ((y - tipY) * r) / Math.sqrt(d * d - r * r)
  return Math.abs(x - cx) <= half
}

function icon(size, { maskable }) {
  const radius = maskable ? 0 : size * 0.22 // maskable icons are cropped by the OS
  const scale = maskable ? 0.6 : 0.75 // keep the drop inside the safe zone
  const cx = size / 2
  const r = size * 0.2 * scale
  const cy = size / 2 + r * 0.55
  return png(size, (x, y) => {
    const dx = Math.max(radius - x, 0, x - (size - radius))
    const dy = Math.max(radius - y, 0, y - (size - radius))
    const inside = radius === 0 || dx * dx + dy * dy <= radius * radius
    if (!inside) return [0, 0, 0, 0]
    return inDrop(x, y, cx, cy, r) ? [...WHITE, 255] : [...TEAL, 255]
  })
}

writeFileSync('public/icon-192.png', icon(192, { maskable: false }))
writeFileSync('public/icon-512.png', icon(512, { maskable: false }))
writeFileSync('public/icon-maskable-512.png', icon(512, { maskable: true }))
console.log('Icons written to public/')
