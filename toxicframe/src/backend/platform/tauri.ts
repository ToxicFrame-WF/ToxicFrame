import { invoke } from '@tauri-apps/api/core'
import { emit, listen } from '@tauri-apps/api/event'
import { getVersion } from '@tauri-apps/api/app'
import { Window, availableMonitors, primaryMonitor, type Monitor } from '@tauri-apps/api/window'
import {
  register,
  unregister,
  unregisterAll,
  isRegistered
} from '@tauri-apps/plugin-global-shortcut'
import { fetch as tauriFetch } from '@tauri-apps/plugin-http'
import {
  isPermissionGranted,
  requestPermission,
  sendNotification
} from '@tauri-apps/plugin-notification'
import type { DisplayInfo, GameArea, Platform, PlatformSocket } from './platform.ts'

let socketIds = 0
let permitted: Promise<boolean> | undefined // asked once
async function sendNote(title: string, body: string, silent?: boolean): Promise<void> {
  permitted ??= isPermissionGranted().then(
    async (ok) => ok || (await requestPermission()) === 'granted'
  )
  if (await permitted) sendNotification({ title, body, silent })
}

const toDisplay = (m: Monitor): DisplayInfo => ({
  id: `${m.position.x},${m.position.y}`,
  scaleFactor: m.scaleFactor,
  bounds: { x: m.position.x, y: m.position.y, width: m.size.width, height: m.size.height },
  widthPx: m.size.width,
  heightPx: m.size.height
})

let shotN = 0
// Our accelerator strings are Electron's; the plugin spells the numpad keys differently
const accel = (a: string): string => a.replace(/(^|\+)num(\d)$/, '$1Numpad$2')

const tauriNative: Pick<
  Platform,
  'foregroundWindow' | 'locate' | 'captureArea' | 'hotkeys' | 'panels'
> = {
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
      id: shot.id,
      release: () => void invoke('shot_release', { id: shot.id }).catch(() => {}),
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
    unregisterAll: () => unregisterAll().catch(() => {}),
    isRegistered: (a) => isRegistered(accel(a)).catch(() => false)
  },
  panels: {
    // creation is serialised per call by the caller; Rust answers false if it already exists
    open: async (name) => void (await invoke('panel_open', { name })),
    close: (name) => invoke('panel_close', { name }),
    show: (name) => invoke('panel_show', { name }),
    hide: (name) => invoke('panel_hide', { name }),
    place: (name, r) => invoke('panel_place', { name, x: r.x, y: r.y, w: r.width, h: r.height }),
    capture: (name, visible) => invoke('panel_capture', { name, visible }),
    takeMouse: (names) => invoke<boolean>('panel_take_mouse', { names }),
    giveBack: () => invoke('panel_give_back'),
    onMoved: (cb) => listenSync('panel:moved', cb),
    onBlur: (cb) => listenSync('panel:blur', cb)
  }
}

// listen() is async; the returned stopper works even if called before it resolved
function listenSync<T>(event: string, cb: (p: T) => void): () => void {
  let stop = false
  let un: (() => void) | undefined
  void listen<T>(event, (e) => cb(e.payload)).then((f) => (stop ? f() : (un = f)))
  return () => {
    stop = true
    un?.()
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
      ),
    // src-tauri/src/ocr_win.rs
    ocr: {
      warm: () => invoke<void>('ocr_warm'),
      read: (id, boxes) => invoke<string[][]>('ocr_read', { id, boxes }),
      colors: (id, rects) => invoke<[number, number, number][]>('shot_colors', { id, rects })
    }
  }
}
