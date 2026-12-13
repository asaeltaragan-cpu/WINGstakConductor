// Generates the app/tray icon as a PNG at runtime, so the repo carries no binary assets.
import { deflateSync } from 'node:zlib'
import { nativeImage, type NativeImage } from 'electron'

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

/** Rounded orange tile with three dark "worktree" bars. `badge` adds a red dot (attention). */
export function makeIcon(size = 32, badge = false): NativeImage {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  const r = size * 0.22
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    for (let x = 0; x < size; x++) {
      const i = y * (size * 4 + 1) + 1 + x * 4
      const cx = Math.min(Math.max(x + 0.5, r), size - r)
      const cy = Math.min(Math.max(y + 0.5, r), size - r)
      const inside = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r
      if (!inside) continue
      let [R, G, B] = [0xe0, 0x8a, 0x3c]
      const u = x / size
      const v = y / size
      const bar = (y0: number, x1: number) => v > y0 && v < y0 + 0.11 && u > 0.22 && u < x1
      if (bar(0.25, 0.78) || bar(0.445, 0.62) || bar(0.64, 0.7)) [R, G, B] = [0x16, 0x1a, 0x1f]
      if (badge && Math.hypot(u - 0.8, v - 0.2) < 0.17) [R, G, B] = [0xe5, 0x48, 0x4d]
      raw[i] = R
      raw[i + 1] = G
      raw[i + 2] = B
      raw[i + 3] = 255
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ])
  return nativeImage.createFromBuffer(png)
}
