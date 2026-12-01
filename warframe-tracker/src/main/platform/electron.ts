import { app, BrowserWindow, Notification, net, safeStorage } from 'electron'
import { execFile } from 'child_process'
import { randomBytes } from 'crypto'
import { existsSync, readFileSync, openSync, closeSync, fstatSync } from 'fs'
import { homedir } from 'os'
import { readFully } from '../readFully'
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'fs/promises'
import { dirname, join } from 'path'
import type { Platform, PlatformSocket } from './platform'
import { electronNative } from './electronNative'

const missing = (e: unknown): boolean => (e as NodeJS.ErrnoException)?.code === 'ENOENT'

const secretFile = (): string => join(app.getPath('userData'), 'wfm-account.json')

// Linux: Warframe runs in a Proton prefix inside whichever Steam library holds the game.
function linuxLogPath(): string | null {
  const rel =
    'steamapps/compatdata/230410/pfx/drive_c/users/steamuser/AppData/Local/Warframe/EE.log'
  const roots = [join(homedir(), '.local/share/Steam'), join(homedir(), '.steam/steam')]
  for (const root of [...roots]) {
    try {
      const vdf = readFileSync(join(root, 'steamapps/libraryfolders.vdf'), 'utf8')
      for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) roots.push(m[1].replace(/\\/g, '/'))
    } catch {
      /* no such Steam root */
    }
  }
  return roots.map((r) => join(r, rel)).find((p) => existsSync(p)) ?? null
}

function gameLogPath(): string | null {
  if (process.platform === 'linux') return linuxLogPath()
  const local = process.env.LOCALAPPDATA
  return local ? join(local, 'Warframe', 'EE.log') : null
}

export const electronPlatform: Platform = {
  ...electronNative,
  get appVersion() {
    return app.getVersion()
  },
  // resolved on every call: index.ts changes userData after startup begins
  dataPath: (...parts) => join(app.getPath('userData'), ...parts),
  async readText(path) {
    try {
      return await readFile(path, 'utf8')
    } catch (e) {
      if (missing(e)) return null
      throw e
    }
  },
  async writeTextAtomic(path, text) {
    await mkdir(dirname(path), { recursive: true })
    const tmp = `${path}.${randomBytes(4).toString('hex')}.tmp`
    try {
      await writeFile(tmp, text)
      await rename(tmp, path)
    } catch (e) {
      await rm(tmp, { force: true }).catch(() => {})
      throw e
    }
  },
  async exists(path) {
    try {
      await stat(path)
      return true
    } catch (e) {
      if (missing(e)) return false
      throw e
    }
  },
  async modifiedAt(path) {
    try {
      return (await stat(path)).mtimeMs
    } catch (e) {
      if (missing(e)) return null
      throw e
    }
  },
  remove: (path) => rm(path, { force: true }),
  async list(dir) {
    try {
      return await readdir(dir)
    } catch (e) {
      if (missing(e)) return []
      throw e
    }
  },
  fetch: (url, init) => net.fetch(url, init),
  openSocket(url, opts) {
    // headers are an option of Node's built-in WebSocket, not the browser API
    const ws = new WebSocket(url, opts as unknown as string)
    const s: PlatformSocket = {
      send: (text) => ws.send(text),
      close: () => ws.close()
    }
    ws.onopen = () => s.onopen?.()
    ws.onmessage = (e) => s.onmessage?.(String(e.data))
    ws.onclose = () => s.onclose?.()
    ws.onerror = () => s.onerror?.('socket error')
    return s
  },
  emit(channel, payload) {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed() && !w.webContents.isDestroyed()) w.webContents.send(channel, payload)
    }
  },
  notify(n) {
    if (!Notification.isSupported()) return
    const w = new Notification({ title: n.title, body: n.body, silent: n.silent ?? true })
    if (n.onClick) w.on('click', n.onClick)
    w.show()
  },
  focusMain() {
    const w = BrowserWindow.getAllWindows()[0]
    if (!w) return
    if (w.isMinimized()) w.restore()
    w.focus()
  },
  // Kept in the old format: the `token` field (safeStorage, base64) of wfm-account.json, next to
  // wfmAccount's `deviceId`. Only 'wfm-token' exists; other fields of the file are preserved.
  async getSecret(name) {
    if (name !== 'wfm-token' || !safeStorage.isEncryptionAvailable()) return null
    try {
      const s = JSON.parse(await readFile(secretFile(), 'utf8')) as { token?: string }
      return s.token ? safeStorage.decryptString(Buffer.from(s.token, 'base64')) : null
    } catch {
      return null
    }
  },
  async setSecret(name, value) {
    if (name !== 'wfm-token') return
    let s: Record<string, unknown> = {}
    try {
      s = JSON.parse(await readFile(secretFile(), 'utf8')) as Record<string, unknown>
    } catch {
      // no file yet
    }
    if (value === null) delete s.token
    else if (safeStorage.isEncryptionAvailable()) {
      s.token = safeStorage.encryptString(value).toString('base64')
    } else return
    await electronPlatform.writeTextAtomic(secretFile(), JSON.stringify(s))
  },
  // the size comes from an open handle: the path's size can lag while the game keeps the log open
  async readGameLog(offset, maxBytes) {
    const path = gameLogPath()
    if (!path) return null
    let fd: number
    try {
      fd = openSync(path, 'r')
    } catch {
      return null
    }
    try {
      const st = fstatSync(fd)
      const buf = Buffer.alloc(Math.max(0, Math.min(maxBytes, st.size - offset)))
      const got = readFully(fd, buf, offset)
      return { size: st.size, id: `${st.ino}:${st.birthtimeMs}`, bytes: buf.subarray(0, got) }
    } finally {
      closeSync(fd)
    }
  },
  runInventoryHelper() {
    if (process.platform !== 'win32') return Promise.resolve({ ok: false, code: 6 })
    const path = (
      app.isPackaged
        ? [join(process.resourcesPath, 'tf-helper.exe')]
        : [join(app.getAppPath(), '..', 'helper', 'target', 'release', 'tf-helper.exe')]
    ).find((p) => existsSync(p))
    if (!path) return Promise.resolve({ ok: false, code: null })
    return new Promise((resolve) => {
      execFile(
        path,
        [],
        { timeout: 90_000, maxBuffer: 128 * 1024 * 1024, windowsHide: true },
        (err, stdout) =>
          resolve(
            err
              ? { ok: false, code: typeof err.code === 'number' ? err.code : 0 }
              : { ok: true, json: stdout }
          )
      )
    })
  },
  // tasklist on Windows, pgrep on Linux; macOS never sees a process as running.
  isProcessRunning(names) {
    if (process.platform === 'linux')
      return Promise.all(
        names.map(
          (n) => new Promise<boolean>((r) => execFile('pgrep', ['-f', n], (err) => r(!err))) // exit 1 = no match
        )
      ).then((a) => a.some(Boolean))
    if (process.platform !== 'win32') return Promise.resolve(false)
    // filtered per name, as before: Windows answers only about that exe instead of listing all
    return Promise.all(
      names.map(
        (n) =>
          new Promise<boolean>((resolve) =>
            execFile(
              'tasklist',
              ['/FI', `IMAGENAME eq ${n}`, '/NH'],
              { windowsHide: true },
              (err, out) => resolve(!err && out.toLowerCase().includes(n.toLowerCase()))
            )
          )
      )
    ).then((a) => a.some(Boolean))
  }
}
