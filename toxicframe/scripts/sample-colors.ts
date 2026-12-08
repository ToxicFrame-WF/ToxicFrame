// Usage: node scripts/sample-colors.ts [shots-dir] [toxicframe-dir-with-fixtures]
// (defaults: .scratch/redo/shots at the repo root, and this checkout)
// Samples the detector's rects from screenshots and writes tests/fixtures/screens/<name>.json
// ({ width, height, menuScale, expected, colors }). Screenshots stay outside the repo (player names).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { sampleRects } from '../src/backend/screenDetect.ts'

export type Img = { width: number; height: number; px: Uint8Array; bpp: number }

/** Minimal PNG decoder: 8-bit RGB/RGBA, non-interlaced, all 5 filters. */
export function decodePng(buf: Buffer): Img {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG')
  let pos = 8
  let width = 0
  let height = 0
  let bpp = 0
  const idat: Buffer[] = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos)
    const type = buf.toString('ascii', pos + 4, pos + 8)
    const data = buf.subarray(pos + 8, pos + 8 + len)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      const [depth, color, , , interlace] = [data[8], data[9], data[10], data[11], data[12]]
      if (depth !== 8 || (color !== 2 && color !== 6) || interlace)
        throw new Error('unsupported PNG')
      bpp = color === 2 ? 3 : 4
    } else if (type === 'IDAT') idat.push(data)
    pos += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * bpp
  const px = new Uint8Array(stride * height)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]
    const src = y * (stride + 1) + 1
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? px[y * stride + i - bpp] : 0
      const b = y ? px[(y - 1) * stride + i] : 0
      const c = y && i >= bpp ? px[(y - 1) * stride + i - bpp] : 0
      let v = raw[src + i]
      if (f === 1) v += a
      else if (f === 2) v += b
      else if (f === 3) v += (a + b) >> 1
      else if (f === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - c)
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      px[y * stride + i] = v & 255
    }
  }
  return { width, height, px, bpp }
}

export function meanRect(img: Img, r: { x: number; y: number; w: number; h: number }): number[] {
  const x0 = Math.max(0, r.x)
  const y0 = Math.max(0, r.y)
  const x1 = Math.min(img.width, r.x + r.w)
  const y1 = Math.min(img.height, r.y + r.h)
  const sum = [0, 0, 0]
  let n = 0
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const o = (y * img.width + x) * img.bpp
      sum[0] += img.px[o]
      sum[1] += img.px[o + 1]
      sum[2] += img.px[o + 2]
      n++
    }
  return n ? sum.map((s) => Math.round(s / n)) : [0, 0, 0]
}

// screenshot file -> fixture name, expected screen, menu scale (UI sizes match scale 85 in all)
const SHOTS: [string, string, string, number][] = [
  ['picker-all.png', 'picker-all', 'picker', 85],
  ['picker-all-relic-selected-old-overlay.png', 'picker-selected-old-overlay', 'picker', 85],
  ['menu-relics-all.png', 'menu-relics-all', 'picker', 85],
  ['menu-relics-axi-era.png', 'menu-relics-axi', 'picker', 85],
  ['menu-relics-axi-era-2.png', 'menu-relics-axi-2', 'picker', 85],
  ['menu-relics-lith-era.png', 'menu-relics-lith', 'picker', 85],
  ['menu-relics-meso-era.png', 'menu-relics-meso', 'picker', 85],
  ['menu-relics-neo-era.png', 'menu-relics-neo', 'picker', 85],
  ['menu-relics-requiem.png', 'menu-relics-requiem', 'picker', 85],
  ['menu-relics-live-search.png', 'menu-relics-live-search', 'picker', 85],
  ['rewards-4.png', 'rewards-4', 'rewards', 85],
  ['rewards-4-old-overlay.png', 'rewards-4-old-overlay', 'rewards', 85],
  ['riven-cycle.png', 'riven-cycle', 'rivenCycle', 85],
  ['riven-confirm.png', 'riven-confirm', 'rivenCycle', 85],
  ['riven-confirm-locked-trait.png', 'riven-confirm-locked', 'rivenCycle', 85],
  ['riven-chat-item-details.png', 'riven-chat', 'rivenChat', 85],
  ['loading.png', 'loading', 'none', 85],
  // Vitruvian UI theme (the game's default; the shots above are Stalker), 2026-12-08
  ['Vitruvian/Screenshot 2026-12-08 184111.png', 'vitruvian-menu-relics-all', 'picker', 85],
  ['Vitruvian/Screenshot 2026-12-08 184117.png', 'vitruvian-menu-relics-lith', 'picker', 85],
  ['Vitruvian/Screenshot 2026-12-08 184119.png', 'vitruvian-menu-relics-meso', 'picker', 85],
  ['Vitruvian/Screenshot 2026-12-08 184123.png', 'vitruvian-menu-relics-neo', 'picker', 85],
  ['Vitruvian/Screenshot 2026-12-08 184125.png', 'vitruvian-menu-relics-axi', 'picker', 85],
  ['Vitruvian/Screenshot 2026-12-08 184128.png', 'vitruvian-menu-relics-requiem', 'picker', 85],
  ['Vitruvian/Screenshot 2026-12-08 184227.png', 'vitruvian-loading', 'none', 85],
  ['Vitruvian/Screenshot 2026-12-08 184650.png', 'vitruvian-rewards-4', 'rewards', 85],
  ['Vitruvian/Screenshot 2026-12-08 184704.png', 'vitruvian-picker-selected', 'picker', 85],
  ['Vitruvian/Screenshot 2026-12-08 185245.png', 'vitruvian-rewards-4-b', 'rewards', 85],
  ['Vitruvian/Screenshot 2026-12-08 185301.png', 'vitruvian-picker-all', 'picker', 85],
  ['Vitruvian/Screenshot 2026-12-08 185529.png', 'vitruvian-riven-cycle', 'rivenCycle', 85],
  ['Vitruvian/Screenshot 2026-12-08 185541.png', 'vitruvian-riven-confirm', 'rivenCycle', 85],
  ['Vitruvian/Screenshot 2026-12-08 185602.png', 'vitruvian-riven-chat', 'rivenChat', 85],
  // High Contrast UI theme (the colour-blind one), 2026-12-08
  ['High Contrast/Screenshot 2026-12-08 185745.png', 'high-contrast-menu-relics-all', 'picker', 85],
  [
    'High Contrast/Screenshot 2026-12-08 185749.png',
    'high-contrast-menu-relics-lith',
    'picker',
    85
  ],
  [
    'High Contrast/Screenshot 2026-12-08 185752.png',
    'high-contrast-menu-relics-meso',
    'picker',
    85
  ],
  ['High Contrast/Screenshot 2026-12-08 185754.png', 'high-contrast-menu-relics-neo', 'picker', 85],
  ['High Contrast/Screenshot 2026-12-08 185757.png', 'high-contrast-menu-relics-axi', 'picker', 85],
  [
    'High Contrast/Screenshot 2026-12-08 185801.png',
    'high-contrast-menu-relics-requiem',
    'picker',
    85
  ],
  ['High Contrast/Screenshot 2026-12-08 185811.png', 'high-contrast-riven-cycle', 'rivenCycle', 85],
  [
    'High Contrast/Screenshot 2026-12-08 185814.png',
    'high-contrast-riven-cycle-locked',
    'rivenCycle',
    85
  ],
  [
    'High Contrast/Screenshot 2026-12-08 185822.png',
    'high-contrast-riven-confirm',
    'rivenCycle',
    85
  ],
  ['High Contrast/Screenshot 2026-12-08 185833.png', 'high-contrast-riven-chat', 'rivenChat', 85],
  ['High Contrast/Screenshot 2026-12-08 190257.png', 'high-contrast-rewards-4', 'rewards', 85],
  ['High Contrast/Screenshot 2026-12-08 190306.png', 'high-contrast-picker-selected', 'picker', 85],
  ['High Contrast/Screenshot 2026-12-08 190857.png', 'high-contrast-rewards-4-b', 'rewards', 85],
  [
    'High Contrast/Screenshot 2026-12-08 190915.png',
    'high-contrast-picker-selected-b',
    'picker',
    85
  ],
  ['High Contrast/Screenshot 2026-12-08 191032.png', 'high-contrast-mission-complete', 'none', 85],
  ['High Contrast/Screenshot 2026-12-08 191058.png', 'high-contrast-picker-meso', 'picker', 85]
]
// extra shots inside the repo's tests/fixtures (no player names), also written as colour fixtures
const EXTRA: [string, string, string, number][] = [
  ['tests/fixtures/riven/skiajati-cycle.png', 'riven-skiajati-cycle', 'rivenCycle', 85],
  ['tests/fixtures/riven/skiajati-confirm.png', 'riven-skiajati-confirm', 'rivenCycle', 85],
  // not tracked in git (may be missing in a worktree: pass the main checkout as 2nd argument)
  ['tests/fixtures/reward-screen-2560x1440-scale85.png', 'rewards-fixture', 'rewards', 85]
]

if (import.meta.main) {
  const root = resolve(import.meta.dirname, '..')
  const shots = resolve(process.argv[2] ?? join(root, '..', '.scratch', 'redo', 'shots'))
  const out = join(root, 'tests', 'fixtures', 'screens')
  mkdirSync(out, { recursive: true })
  const jobs = [
    ...SHOTS.map(([f, ...r]) => [join(shots, f), ...r] as const),
    ...EXTRA.map(([f, ...r]) => [join(resolve(process.argv[3] ?? root), f), ...r] as const)
  ]
  for (const [file, name, expected, menuScale] of jobs) {
    let img: Img
    try {
      img = decodePng(readFileSync(file))
    } catch (e) {
      console.warn('skip', name, (e as Error).message)
      continue
    }
    const colors: Record<string, number[]> = {}
    for (const [k, r] of Object.entries(sampleRects(img.width, img.height, menuScale)))
      colors[k] = meanRect(img, r)
    const json = { width: img.width, height: img.height, menuScale, expected, colors }
    writeFileSync(join(out, `${name}.json`), JSON.stringify(json, null, 1) + '\n')
    console.log('wrote', name)
  }
}
