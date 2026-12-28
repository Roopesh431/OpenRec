import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { deflateSync } from 'node:zlib'

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i]
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
  }
  return (c ^ 0xffffffff) >>> 0
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crcBuf])
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const stride = width * 4 + 1
  const raw = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4)
  }

  const idat = deflateSync(raw, { level: 9 })
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ])
}

function roundedRectCoverage(px, py, size, radius) {
  const cx = Math.max(radius, Math.min(size - radius, px))
  const cy = Math.max(radius, Math.min(size - radius, py))
  const dx = px - cx
  const dy = py - cy
  const dist = Math.sqrt(dx * dx + dy * dy)
  return Math.max(0, Math.min(1, radius - dist + 0.5))
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4)
  const radius = size * 0.24
  const center = size / 2
  const outerR = size * 0.30
  const innerR = size * 0.14

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const px = x + 0.5
      const py = y + 0.5
      const bgAlpha = roundedRectCoverage(px, py, size, radius)

      // Subtle vertical gradient from #8b6eff to #6642f5
      const t = y / size
      let r = Math.round(139 * (1 - t) + 102 * t)
      let g = Math.round(110 * (1 - t) + 66 * t)
      let b = Math.round(255 * (1 - t) + 245 * t)

      const d = Math.hypot(px - center, py - center)
      // White outer record ring
      const ringAlpha =
        Math.max(0, Math.min(1, outerR - d + 0.5)) *
        Math.max(0, Math.min(1, d - innerR * 1.35 + 0.5))

      // Coral/red center record dot
      const dotAlpha = Math.max(0, Math.min(1, innerR - d + 0.5))

      if (ringAlpha > 0) {
        r = Math.round(r * (1 - ringAlpha) + 255 * ringAlpha)
        g = Math.round(g * (1 - ringAlpha) + 255 * ringAlpha)
        b = Math.round(b * (1 - ringAlpha) + 255 * ringAlpha)
      }
      if (dotAlpha > 0) {
        r = Math.round(r * (1 - dotAlpha) + 255 * dotAlpha)
        g = Math.round(g * (1 - dotAlpha) + 92 * dotAlpha)
        b = Math.round(b * (1 - dotAlpha) + 108 * dotAlpha)
      }

      const idx = (y * size + x) * 4
      rgba[idx] = r
      rgba[idx + 1] = g
      rgba[idx + 2] = b
      rgba[idx + 3] = Math.round(bgAlpha * 255)
    }
  }

  return encodePng(size, size, rgba)
}

const outDir = resolve(import.meta.dirname, '..', 'chrome-extension', 'public', 'icons')
mkdirSync(outDir, { recursive: true })

for (const size of [16, 32, 48, 128]) {
  const filePath = resolve(outDir, `icon${size}.png`)
  writeFileSync(filePath, renderIcon(size))
  console.log(`Generated ${filePath}`)
}
