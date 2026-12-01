// Electron side of the 5.8 platform members: OCR child process, foreground window, screen capture,
// overlay window and global hotkeys. Keep the OCR script in step with src-tauri/ocr.ps1.
import {
  app,
  BrowserWindow,
  desktopCapturer,
  globalShortcut,
  nativeImage,
  screen,
  type Display,
  type NativeImage
} from 'electron'
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import { tsvLines } from '../ocrTsv'
import { ocrImage } from '../ocr'
import type { DisplayInfo, GameArea, OcrProcess, Platform, Rect, Shot } from './platform'

// One long-lived PowerShell: reads a PNG path per stdin line, writes one JSON line per image.
// '::rect' answers with the active window's client area "x,y,w,h" in screen pixels.
// The line '::fg' instead answers with the foreground window's process name (no start-up cost).
const SCRIPT = `
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics,ContentType=WindowsRuntime]
$asTask=([System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'})[0]
function Await($op,$t){$task=$asTask.MakeGenericMethod($t).Invoke($null,@($op));$task.Wait();$task.Result}
$null=[Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]
$e=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if(-not $e){$e=[Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('en-US'))}
Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int p); [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r); [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p); public struct RECT { public int L, T, R, B; } public struct POINT { public int X, Y; }'
[Console]::Out.WriteLine('{"ready":true}');[Console]::Out.Flush()
while(($path=[Console]::In.ReadLine()) -ne $null){
  if($path -eq '::rect'){
    $h=[W.U]::GetForegroundWindow();$r=New-Object W.U+RECT;$pt=New-Object W.U+POINT
    [void][W.U]::GetClientRect($h,[ref]$r);[void][W.U]::ClientToScreen($h,[ref]$pt)
    $o=@{lines=@("$($pt.X),$($pt.Y),$($r.R),$($r.B)")}
    [Console]::Out.WriteLine((ConvertTo-Json $o -Compress));[Console]::Out.Flush();continue
  }
  if($path -eq '::fg'){
    $p=0;[void][W.U]::GetWindowThreadProcessId([W.U]::GetForegroundWindow(),[ref]$p)
    $o=@{lines=@((Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName)}
    [Console]::Out.WriteLine((ConvertTo-Json $o -Compress));[Console]::Out.Flush();continue
  }
  try{
    if(-not $e){throw 'No Windows OCR language available: install the English (en-US) language pack in Windows settings'}
    $f=Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile])
    $s=Await ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $d=Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $b=Await ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $r=Await ($e.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult])
    $o=@{lines=@($r.Lines|%{$_.Text})}
  }catch{ $o=@{error=$_.Exception.Message;lines=@()} }
  [Console]::Out.WriteLine((ConvertTo-Json $o -Compress));[Console]::Out.Flush()
}`

function ocrTempDir(): string {
  const d = join(app.getPath('temp'), 'toxicframe-ocr')
  mkdirSync(d, { recursive: true })
  return d
}

// A fresh name per capture: rewriting one fixed file failed with "UNKNOWN: open" while the OCR
// process (or a virus scanner) still held the previous copy. 32 names rotate, so the folder stays small.
let tempN = 0
const ocrTempFile = (name: string): string => join(ocrTempDir(), `${tempN++ % 32}-${name}`)

let proc: ChildProcessWithoutNullStreams | null = null
let lineCb: (l: string) => void = () => undefined
let exitCb: () => void = () => undefined

const ocrProcess: OcrProcess = {
  start() {
    proc?.kill()
    const scriptFile = join(ocrTempDir(), 'ocr.ps1') // -File: stdin stays ours (-EncodedCommand hung)
    writeFileSync(scriptFile, SCRIPT)
    const p = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptFile],
      { windowsHide: true }
    )
    proc = p
    let buf = ''
    return new Promise<void>((resolve, reject) => {
      let up = false
      p.stdout.setEncoding('utf8')
      p.stdout.on('data', (d: string) => {
        buf += d
        let i: number
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim()
          buf = buf.slice(i + 1)
          if (!line) continue
          if (!up) {
            up = true
            resolve()
          } else if (proc === p) lineCb(line)
        }
      })
      const dead = (): void => {
        if (!up) reject(new Error('OCR process failed to start'))
        if (proc === p) {
          proc = null
          exitCb()
        }
      }
      p.stdin.on('error', () => undefined) // EPIPE after the process died: 'exit' already fails the jobs
      p.on('exit', dead)
      p.on('error', dead)
    })
  },
  send: (line) => void proc?.stdin.write(line + '\n'),
  stop() {
    const p = proc
    proc = null
    p?.kill()
  },
  onLine: (cb) => (lineCb = cb),
  onExit: (cb) => (exitCb = cb)
}

// Linux: same '::fg' / '::rect' / png-path protocol, answered by xdotool and the tesseract CLI.
// A missing tool logs once and answers empty, so callers see "not Warframe / no rect / no text".
const warned = new Set<string>()
function run(cmd: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve) =>
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 16e6 }, (err, out) => {
      if (err && (err as NodeJS.ErrnoException).code === 'ENOENT' && !warned.has(cmd)) {
        warned.add(cmd)
        console.warn(
          `[ocr] '${cmd}' not found: install ${cmd === 'tesseract' ? 'tesseract and tesseract-data-eng' : 'xdotool'}`
        )
      }
      resolve(err ? '' : out)
    })
  )
}

async function linuxJob(job: string, timeoutMs: number): Promise<string[]> {
  if (job === '::fg' || job === '::rect') {
    const id = (await run('xdotool', ['getactivewindow'], timeoutMs)).trim()
    const pid = id && (await run('xdotool', ['getwindowpid', id], timeoutMs)).trim()
    let cmd = ''
    try {
      cmd = pid && /^\d+$/.test(pid) ? readFileSync(`/proc/${pid}/cmdline`, 'utf8') : ''
    } catch {
      /* process gone */
    }
    if (!/Warframe\.x64\.exe/i.test(cmd)) return []
    if (job === '::fg') return ['Warframe']
    const g = Object.fromEntries(
      (await run('xdotool', ['getwindowgeometry', '--shell', id], timeoutMs))
        .split('\n')
        .map((l) => l.split('='))
    )
    return g.WIDTH ? [`${g.X},${g.Y},${g.WIDTH},${g.HEIGHT}`] : []
  }
  // psm 6: reward name boxes are one block of 1-2 lines
  return tsvLines(
    await run('tesseract', [job, 'stdout', '-l', 'eng', '--psm', '6', 'tsv'], timeoutMs)
  )
}

function info(d: Display): DisplayInfo {
  return {
    id: String(d.id),
    scaleFactor: d.scaleFactor,
    bounds: d.bounds,
    widthPx: Math.round(d.size.width * d.scaleFactor),
    heightPx: Math.round(d.size.height * d.scaleFactor)
  }
}

// dark text on light: the reward screen's thin red title only reads this way
function inverted(img: NativeImage): NativeImage {
  const size = img.getSize()
  const px = Buffer.from(img.toBitmap()) // BGRA
  for (let i = 0; i < px.length; i += 4) {
    const grey = 255 - Math.round(px[i] * 0.11 + px[i + 1] * 0.59 + px[i + 2] * 0.3)
    px[i] = px[i + 1] = px[i + 2] = grey
  }
  return nativeImage.createFromBitmap(px, size)
}

function shotOf(img: NativeImage): Shot {
  const { width, height } = img.getSize()
  return {
    width,
    height,
    async box(b, name, o) {
      const f = ocrTempFile(name)
      let part = img
        .crop({ x: b.x, y: b.y, width: b.w, height: b.h })
        .resize({ width: b.w * 2, height: b.h * 2, quality: 'best' })
      if (o?.invert) part = inverted(part)
      writeFileSync(f, part.toPNG())
      return f
    }
  }
}

// the overlay: one see-through, always-on-top window over the game (borderless windowed only)
let win: BrowserWindow | null = null
function ensureWin(): BrowserWindow {
  if (win && !win.isDestroyed()) return win
  const { bounds } = screen.getPrimaryDisplay()
  win = new BrowserWindow({
    ...bounds,
    show: false,
    title: 'ToxicFrame Overlay',
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: false }
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setIgnoreMouseEvents(true)
  win.on('page-title-updated', (e) => e.preventDefault()) // keep a stable title for window rules
  if (is.dev && process.env['ELECTRON_RENDERER_URL'])
    win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}#overlay`)
  else win.loadFile(join(__dirname, '../renderer/index.html'), { hash: 'overlay' })
  win.on('closed', () => (win = null))
  return win
}

export const electronNative: Pick<
  Platform,
  | 'ocrProcess'
  | 'ocrDirect'
  | 'foregroundWindow'
  | 'locate'
  | 'captureArea'
  | 'shotFromFile'
  | 'overlayWindow'
  | 'hotkeys'
> = {
  ocrProcess,
  ocrDirect: process.platform === 'linux' ? linuxJob : undefined,
  async foregroundWindow(wantRect) {
    try {
      const p = (await ocrImage('::fg', 3000)).text
      if (!p) return null
      let rect: Rect | null = null
      if (wantRect) {
        const [x, y, width, height] = (await ocrImage('::rect', 3000)).text.split(',').map(Number)
        if (width > 0 && height > 0) rect = { x, y, width, height }
      }
      return { process: p, rect }
    } catch {
      return null
    }
  },
  async locate(r): Promise<GameArea> {
    if (r) {
      const dip = screen.screenToDipRect(null, r)
      const d = screen.getDisplayMatching(dip)
      const sf = d.scaleFactor
      return {
        display: info(d),
        x: Math.round((dip.x - d.bounds.x) * sf),
        y: Math.round((dip.y - d.bounds.y) * sf),
        w: r.width,
        h: r.height
      }
    }
    const d = info(screen.getPrimaryDisplay())
    return { display: d, x: 0, y: 0, w: d.widthPx, h: d.heightPx }
  },
  async captureArea(area, scale) {
    const id = area.display.id
    const thumbnailSize = {
      width: Math.round(area.display.widthPx * scale),
      height: Math.round(area.display.heightPx * scale)
    }
    const srcs = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize })
    // Linux/X11 leaves display_id empty: sources then follow the display order
    const src =
      srcs.find((s) => s.display_id === id) ??
      (process.platform === 'linux'
        ? srcs[screen.getAllDisplays().findIndex((x) => String(x.id) === id)]
        : undefined) ??
      srcs[0]
    if (!src) throw new Error('no screen source')
    return shotOf(
      src.thumbnail.crop({
        x: Math.round(area.x * scale),
        y: Math.round(area.y * scale),
        width: Math.round(area.w * scale),
        height: Math.round(area.h * scale)
      })
    )
  },
  shotFromFile: (path) => shotOf(nativeImage.createFromPath(path)),
  overlayWindow: {
    ensure: () => void ensureWin(),
    show() {
      const w = ensureWin()
      if (!w.isVisible()) w.showInactive() // never take focus from the game
    },
    hide: () => win?.hide(),
    setClickable: (on) => win?.setIgnoreMouseEvents(!on),
    place(display) {
      const w = ensureWin()
      const b = w.getBounds()
      const n = display.bounds
      if (b.x !== n.x || b.y !== n.y || b.width !== n.width || b.height !== n.height) w.setBounds(n)
    },
    destroy() {
      win?.destroy()
      win = null
    }
  },
  hotkeys: {
    register: async (accel, cb) => globalShortcut.register(accel, cb),
    unregister: async (accel) => globalShortcut.unregister(accel),
    unregisterAll: async () => globalShortcut.unregisterAll()
  }
}
