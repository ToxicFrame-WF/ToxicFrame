import { invoke } from '@tauri-apps/api/core'
import { emit, listen } from '@tauri-apps/api/event'
import { getVersion } from '@tauri-apps/api/app'
import { Window, availableMonitors, primaryMonitor, type Monitor } from '@tauri-apps/api/window'
import { WebviewWindow } from '@tauri-apps/api/webviewWindow'
import { PhysicalPosition, PhysicalSize } from '@tauri-apps/api/dpi'
import { register, unregister, unregisterAll } from '@tauri-apps/plugin-global-shortcut'
import { fetch as tauriFetch } from '@tauri-apps/plugin-http'
import {
  isPermissionGranted,
  requestPermission,
  sendNotification
} from '@tauri-apps/plugin-notification'
import type { DisplayInfo, GameArea, OcrProcess, Platform, PlatformSocket } from './platform.ts'

let socketIds = 0
let permitted: Promise<boolean> | undefined // asked once
async function sendNote(title: string, body: string, silent?: boolean): Promise<void> {
  permitted ??= isPermissionGranted().then(
    async (ok) => ok || (await requestPermission()) === 'granted'
  )
  if (await permitted) sendNotification({ title, body, silent })
}

// 5.8 native contract (spec "5.8 native contract"): ocr.rs, screen.rs, global-shortcut, window plugin.
let ocrCur: number | null = null // id of the child whose lines we trust (the one that said ready)
let ocrWait: { ok: () => void } | null = null
let ocrLine: (l: string) => void = () => undefined
let ocrExit: () => void = () => undefined
let ocrListening: Promise<unknown> | null = null
const ocrProcess: OcrProcess = {
  async start() {
    ocrListening ??= Promise.all([
      listen<[number, string]>('ocr-line', (e) => {
        const [id, line] = e.payload
        if (ocrWait && ocrCur === null && line.includes('"ready"')) {
          ocrCur = id
          ocrWait.ok()
        } else if (id === ocrCur) ocrLine(line)
      }),
      listen<number>('ocr-exit', (e) => {
        if (e.payload === ocrCur) {
          ocrCur = null
          ocrExit()
        }
      })
    ])
    await ocrListening
    ocrCur = null // the old child's exit event must not count
    const up = new Promise<void>((ok) => (ocrWait = { ok }))
    await invoke('ocr_start')
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        up,
        new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error('no ready')), 15_000)))
      ])
    } finally {
      clearTimeout(timer)
      ocrWait = null
    }
  },
  send: (line) =>
    void invoke('ocr_send', { line }).catch(() => {
      ocrCur = null
      ocrExit()
    }),
  stop() {
    ocrCur = null
    void invoke('ocr_stop').catch(() => {})
  },
  onLine: (cb) => (ocrLine = cb),
  onExit: (cb) => (ocrExit = cb)
}

const toDisplay = (m: Monitor): DisplayInfo => ({
  id: `${m.position.x},${m.position.y}`,
  scaleFactor: m.scaleFactor,
  bounds: { x: m.position.x, y: m.position.y, width: m.size.width, height: m.size.height },
  widthPx: m.size.width,
  heightPx: m.size.height
})

let shotN = 0
// The overlay window comes and goes with the game: every call waits for the last open/close,
// and looks the window up again (a cached handle would point at a closed one).
let overlayOps: Promise<unknown> = Promise.resolve()
const overlayOp = (f: () => Promise<unknown>): void => {
  overlayOps = overlayOps.then(f).catch(() => {})
}
const ow = (): Promise<WebviewWindow | null> =>
  overlayOps.then(() => WebviewWindow.getByLabel('overlay'))
let placed = ''
let lastBounds: DisplayInfo['bounds'] | undefined // re-applied to a newly made window
const fitOverlay = async (w: WebviewWindow, b: DisplayInfo['bounds']): Promise<void> => {
  await w.setPosition(new PhysicalPosition(b.x, b.y))
  await w.setSize(new PhysicalSize(b.width, b.height))
}

// Our accelerator strings are Electron's; the plugin spells the numpad keys differently
const accel = (a: string): string => a.replace(/(^|\+)num(\d)$/, '$1Numpad$2')

const tauriNative: Pick<
  Platform,
  'ocrProcess' | 'foregroundWindow' | 'locate' | 'captureArea' | 'overlayWindow' | 'hotkeys'
> = {
  ocrProcess,
  async foregroundWindow() {
    const r = await invoke<{
      process: string
      rect: [number, number, number, number] | null
    } | null>('foreground_window').catch(() => null)
    return (
      r && {
        process: r.process,
        rect: r.rect && { x: r.rect[0], y: r.rect[1], width: r.rect[2], height: r.rect[3] }
      }
    )
  },
  async locate(r): Promise<GameArea> {
    const all = await availableMonitors()
    const main = (await primaryMonitor()) ?? all[0]
    const m =
      (r &&
        all.find(
          (x) =>
            r.x >= x.position.x &&
            r.y >= x.position.y &&
            r.x < x.position.x + x.size.width &&
            r.y < x.position.y + x.size.height
        )) ||
      main
    if (!m) throw new Error('no monitor')
    const d = toDisplay(m)
    return r
      ? { display: d, x: r.x - m.position.x, y: r.y - m.position.y, w: r.width, h: r.height }
      : { display: d, x: 0, y: 0, w: d.widthPx, h: d.heightPx }
  },
  // One capture_area per Shot (kept in Rust, max 4 / 60 s); boxes crop from it, 2x and optionally
  // inverted like Electron's shotOf. Expired shots surface as a rejected box().
  async captureArea(area, scale) {
    const o = area.display.bounds
    const px = (v: number): number => Math.round(v / scale)
    const shot = await invoke<{ id: number; width: number; height: number }>('capture_area', {
      x: o.x + area.x,
      y: o.y + area.y,
      w: area.w,
      h: area.h
    })
    return {
      width: Math.round(area.w * scale),
      height: Math.round(area.h * scale),
      box: (b, name, opt) =>
        invoke<string>('shot_box', {
          id: shot.id,
          x: px(b.x),
          y: px(b.y),
          w: px(b.w),
          h: px(b.h),
          scale: 2,
          invert: !!opt?.invert,
          name: `${shotN++ % 32}-${name}`
        })
    }
  },
  overlayWindow: {
    ensure() {
      overlayOp(async () => {
        const made = await invoke<boolean>('overlay_open')
        const w = await WebviewWindow.getByLabel('overlay')
        // a new window has the default size: cover the screen it was last placed on
        if (made && w && lastBounds) await fitOverlay(w, lastBounds)
        await w?.setAlwaysOnTop(true)
        await w?.setIgnoreCursorEvents(true)
      })
    },
    // SW_SHOWNOACTIVATE: never takes focus
    show: () => void overlayOps.then(() => invoke('overlay_show')).catch(() => {}),
    hide: () =>
      void ow()
        .then((w) => w?.hide())
        .catch(() => {}),
    // in order with show/hide (overlayOps), so a show can't overtake it
    setClickable: (on) =>
      void overlayOps.then(() => invoke('overlay_clickable', { on })).catch(() => {}),
    place(display) {
      const b = display.bounds
      const key = `${b.x},${b.y},${b.width},${b.height}`
      lastBounds = b
      if (key === placed) return
      placed = key
      void ow()
        .then(async (w) => {
          if (w) await fitOverlay(w, b)
          else placed = '' // no window yet: ensure() places it
        })
        .catch(() => (placed = ''))
    },
    destroy: () =>
      overlayOp(async () => {
        await invoke('overlay_close')
        placed = '' // lastBounds stays: the next window covers the same screen
      })
  },
  hotkeys: {
    async register(a, cb) {
      try {
        await register(accel(a), (e) => e.state === 'Pressed' && cb())
        return true
      } catch {
        return false
      }
    },
    unregister: (a) => unregister(accel(a)).catch(() => {}),
    unregisterAll: () => unregisterAll().catch(() => {})
  }
}

// Platform for the hidden `backend` webview. Never imported by the Electron build.
export async function createTauriPlatform(): Promise<Platform> {
  const [appVersion, dir] = await Promise.all([getVersion(), invoke<string>('data_dir')])
  return {
    ...tauriNative,
    appVersion,
    dataPath: (...parts) => [dir, ...parts].join('/'), // Rust resolves the separators
    readText: (path) => invoke<string | null>('fs_read_text', { path }),
    writeTextAtomic: (path, text) => invoke('fs_write_text', { path, text }),
    exists: (path) => invoke<boolean>('fs_exists', { path }),
    modifiedAt: (path) => invoke<number | null>('fs_modified', { path }),
    remove: (path) => invoke('fs_remove', { path }),
    list: (dir) => invoke<string[]>('fs_list', { dir }),
    fetch: (url, init) => tauriFetch(url, init),
    // Rust command eelog_read (see the spec): bytes come back as a number array or ArrayBuffer
    async readGameLog(offset, maxBytes) {
      const r = await invoke<{ size: number; id?: string; bytes: ArrayBuffer | number[] } | null>(
        'eelog_read',
        { offset, maxBytes }
      )
      return r && { ...r, bytes: new Uint8Array(r.bytes) }
    },
    openSocket(url, opts) {
      // src-tauri/src/wsbridge.rs. The id is ours, so events can't arrive before we know it.
      const id = ++socketIds
      const unlisten: Array<() => void> = []
      const s: PlatformSocket = {
        send: (text) => void invoke('ws_send', { id, text }).catch((e) => s.onerror?.(String(e))),
        close: () => void invoke('ws_close', { id }).catch(() => {})
      }
      const end = (): void => unlisten.splice(0).forEach((f) => f())
      const on = <T>(name: string, fn: (p: T) => void): Promise<void> =>
        listen<{ id: number } & T>(name, (e) => e.payload.id === id && fn(e.payload)).then((f) => {
          unlisten.push(f)
        })
      void (async () => {
        try {
          await Promise.all([
            on('ws:open', () => s.onopen?.()),
            on<{ text: string }>('ws:message', (p) => s.onmessage?.(p.text)),
            on('ws:close', () => (end(), s.onclose?.())),
            on<{ error: string }>('ws:error', (p) => s.onerror?.(p.error))
          ])
          await invoke('ws_open', { id, url, protocols: opts.protocols, headers: opts.headers })
        } catch (e) {
          end()
          s.onerror?.(String(e))
          s.onclose?.()
        }
      })()
      return s
    },
    emit: (channel, payload) => void emit(channel, payload),
    // The desktop plugin has no click event: onClick is dropped.
    notify: (n) => void sendNote(n.title, n.body, n.silent),
    focusMain() {
      void Window.getByLabel('main').then(async (w) => {
        if (!w) return
        await w.unminimize()
        await w.show()
        await w.setFocus()
      })
    },
    // src-tauri/src/secrets.rs (keyring)
    getSecret: (name) => invoke<string | null>('secret_get', { name }),
    setSecret: (name, value) => invoke('secret_set', { name, value }),
    isProcessRunning: (names) => invoke<boolean>('proc_running', { names }),
    // src-tauri/src/inventory.rs; a rejection carries the numeric code
    runInventoryHelper: () =>
      invoke<string>('inventory_fetch').then(
        (json) => ({ ok: true as const, json }),
        (e) => ({ ok: false as const, code: typeof e === 'number' ? e : 7 })
      )
  }
}
