// Real Windows OCR over real riven screenshots, same steps as readRivenTexts (crop the rivenBox,
// 2x resize, OCR) then parseRivenText. Skips when Windows OCR is unavailable.
import { test, mock, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { registerHooks } from 'node:module'
import { mockExports } from './mockExports.ts'

mock.module(
  'electron',
  mockExports({
    app: { getPath: () => tmpdir() },
    BrowserWindow: class {},
    desktopCapturer: {},
    globalShortcut: {},
    nativeImage: {},
    screen: {}
  })
)
mock.module('@electron-toolkit/utils', mockExports({ is: { dev: false } }))
registerHooks({
  resolve: (spec, ctx, next) => {
    try {
      return next(spec, ctx)
    } catch (e) {
      if (spec.startsWith('.')) return next(spec + '.ts', ctx)
      throw e
    }
  }
})
const { setPlatform } = await import('../src/main/platform/platform.ts')
const { electronNative } = await import('../src/main/platform/electronNative.ts')
// the real PowerShell OCR child; without a platform ocrImage threw and both tests skipped
setPlatform({ ocrProcess: electronNative.ocrProcess } as Parameters<typeof setPlatform>[0])
const { ocrImage, shutdownOcr } = await import('../src/main/ocr.ts')
const { rivenBox, RIVEN_SHOW_RANKED, RIVEN_OLD_OFFSET } =
  await import('../src/main/rewardGeometry.ts')
const { parseRivenText } = await import('../src/main/rivenParse.ts')

const dir = mkdtempSync(join(tmpdir(), 'rivenocr-'))
const ps1 = join(dir, 'crop.ps1')
// System.Drawing stands in for Electron's NativeImage crop + resize (no Electron in node tests)
writeFileSync(
  ps1,
  `param([string]$src,[string]$dst,[int]$x,[int]$y,[int]$w,[int]$h)
Add-Type -AssemblyName System.Drawing
$i=[Drawing.Image]::FromFile($src)
$b=New-Object Drawing.Bitmap ($w*2),($h*2)
$g=[Drawing.Graphics]::FromImage($b)
$g.InterpolationMode='HighQualityBicubic'
$g.DrawImage($i,(New-Object Drawing.Rectangle 0,0,($w*2),($h*2)),$x,$y,$w,$h,'Pixel')
$b.Save($dst,[Drawing.Imaging.ImageFormat]::Png)`
)

const fixture = (n: string): string =>
  fileURLToPath(new URL(`./fixtures/riven/${n}`, import.meta.url))
const WEAPONS = ['Skiajati', 'Skana', 'Kuva Skana']
const SCALE = 85
let n = 0

async function read(
  file: string,
  offset: number,
  box?: { x: number; y: number; w: number; h: number }
): Promise<string[]> {
  const src = fixture(file)
  // PNG header: width at byte 16
  const w = (await import('node:fs')).readFileSync(src).readUInt32BE(16)
  const k = w / 2560 // the fixtures are at menu scale 85, the reference
  const b = box
    ? {
        x: Math.round(box.x * k),
        y: Math.round(box.y * k),
        w: Math.round(box.w * k),
        h: Math.round(box.h * k)
      }
    : rivenBox(w, SCALE, offset)
  const out = join(dir, `${n++}.png`)
  execFileSync('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    ps1,
    src,
    out,
    String(b.x),
    String(b.y),
    String(b.w),
    String(b.h)
  ])
  return (await ocrImage(out)).lines
}

let ocrOk = true
try {
  await ocrImage(fixture('skiajati-cycle.png'), 20000)
} catch {
  ocrOk = false
}
after(() => shutdownOcr())
const opts = { skip: ocrOk ? false : 'Windows OCR not available' }

const rounded = (p: ReturnType<typeof parseRivenText>): [string | undefined, number][] =>
  p.stats.map((s) => [s.tag, Math.round(s.value * 1000) / 1000])

test('riven cycle screen: Skiajati Locti-cronitio', opts, async () => {
  const lines = await read('skiajati-cycle.png', 0)
  const p = parseRivenText(lines, WEAPONS)
  assert.equal(p.weapon, 'Skiajati')
  assert.equal(p.name, 'Skiajati Locti-cronitio')
  assert.deepEqual(
    p.stats.map((s) => [s.label.toLowerCase(), Math.round(s.value * 1000) / 1000]),
    [
      ['range', 2.3],
      ['electricity', 0.914],
      ['attack speed', 0.598],
      ['damage to infested', -0.41]
    ]
  )
  assert.equal(rounded(p).length, 4)
})

test('riven confirm screen: new card is read, old card on the left', opts, async () => {
  const now = await read('skiajati-confirm.png', 0)
  const old = await read('skiajati-confirm.png', RIVEN_OLD_OFFSET)
  const p = parseRivenText(now, WEAPONS)
  assert.equal(p.weapon, 'Skiajati')
  assert.equal(p.name, 'Skiajati Vexi-loctium')
  assert.deepEqual(
    p.stats.map((s) => [s.label.toLowerCase(), Math.round(s.value * 1000) / 1000]),
    [
      ['range', 2.3],
      ['initial combo', 25.2],
      ['electricity', 1.09],
      ['status chance', -0.755]
    ]
  )
  assert.equal(parseRivenText(old, WEAPONS).name, 'Skiajati Locti-cronitio')
})

test(
  'riven screens: "SHOW RANKED" row reads on both (keeps the panel up while cycling)',
  opts,
  async () => {
    for (const f of ['skiajati-cycle.png', 'skiajati-confirm.png'])
      assert.match((await read(f, 0, RIVEN_SHOW_RANKED)).join(' '), /SHOW\s*RANKED|SPLICING/i)
  }
)
