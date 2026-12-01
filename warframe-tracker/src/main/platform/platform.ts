// What backend modules need from the host (Electron main process now, a Tauri webview later).
// No Electron or Node imports here, so every backend module can import this and run in both.
/** Text-frame socket; assign the handlers right after openSocket(), and send() from onopen on. */
export interface PlatformSocket {
  send(text: string): void
  close(): void
  onopen?: () => void
  onmessage?: (text: string) => void
  onclose?: () => void
  onerror?: (err: string) => void
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}
/** A monitor. `bounds` is in the host's own units and only goes back into overlayWindow.place(). */
export interface DisplayInfo {
  id: string
  scaleFactor: number
  bounds: Rect
  /** Physical pixels. */
  widthPx: number
  heightPx: number
}
/** Where the game is drawn: physical pixels relative to the display's top-left corner. */
export interface GameArea {
  display: DisplayInfo
  x: number
  y: number
  w: number
  h: number
}
/** A screenshot of a game area. box() cuts a part (coordinates in this shot's pixels) into a PNG
 * file for OCR, enlarged 2x and optionally inverted where the host can, and returns its path. */
export interface Shot {
  width: number
  height: number
  box(
    b: { x: number; y: number; w: number; h: number },
    name: string,
    o?: { invert?: boolean }
  ): Promise<string>
}
/** The OCR child process (PowerShell). Lines are what it prints after its ready line. */
export interface OcrProcess {
  /** Starts a fresh child (replacing any old one); resolves when it is ready, rejects if it never was. */
  start(): Promise<void>
  send(line: string): void
  /** Kills the child; no onExit for it afterwards. */
  stop(): void
  onLine(cb: (line: string) => void): void
  /** The current child died (not called after stop()). */
  onExit(cb: () => void): void
}

export interface Platform {
  appVersion: string
  ocrProcess: OcrProcess
  /** Linux: answers a '::fg' / '::rect' / png-path job without a child process (lines of text). */
  ocrDirect?: (job: string, timeoutMs: number) => Promise<string[]>
  /** Process name without .exe and (with wantRect) client rect in physical px; null if unknown. */
  foregroundWindow(wantRect?: boolean): Promise<{ process: string; rect: Rect | null } | null>
  /** The monitor holding a physical-px screen rect (null: the primary one, whole screen). */
  locate(rect: Rect | null): Promise<GameArea>
  captureArea(area: GameArea, scale: number): Promise<Shot>
  /** Dev only (overlay:simulate): a screenshot file as a Shot. */
  shotFromFile?(path: string): Shot
  overlayWindow: {
    /** Creates it hidden (once). */
    ensure(): void
    /** Without taking focus from the game. */
    show(): void
    hide(): void
    setClickable(on: boolean): void
    place(display: DisplayInfo): void
    destroy(): void
  }
  hotkeys: {
    /** true = registered; false = taken by another app; rejects on an invalid key. */
    register(accel: string, cb: () => void): Promise<boolean>
    unregister(accel: string): Promise<void>
    unregisterAll(): Promise<void>
  }
  /** Absolute path inside the app data folder. */
  dataPath(...parts: string[]): string
  /** null when the file doesn't exist. */
  readText(path: string): Promise<string | null>
  /** Temp file + rename; creates folders. */
  writeTextAtomic(path: string, text: string): Promise<void>
  exists(path: string): Promise<boolean>
  /** Last change in ms since the epoch; null if missing. */
  modifiedAt(path: string): Promise<number | null>
  /** Ok if missing. */
  remove(path: string): Promise<void>
  /** File names; [] if the folder is missing. */
  list(dir: string): Promise<string[]>
  fetch(url: string, init?: RequestInit): Promise<Response>
  /** Send to every app window. */
  emit(channel: string, payload?: unknown): void
  /** OS notification (no sound); does nothing where unsupported. onClick may never fire on some hosts. */
  notify(n: { title: string; body: string; silent?: boolean; onClick?: () => void }): void
  /** Bring the main window to the front (restore if minimized). */
  focusMain(): void
  /** OS-protected secret (e.g. 'wfm-token'); null if unset or unreadable. */
  getSecret(name: string): Promise<string | null>
  /** null deletes. */
  setSecret(name: string, value: string | null): Promise<void>
  /** True if any process with one of these executable names (case-insensitive) is running. */
  isProcessRunning(names: string[]): Promise<boolean>
  /**
   * Warframe's EE.log (outside the data folder). Reads up to maxBytes from offset (fewer at the end of
   * the file; empty if offset is past it). size = file size now, id = identity of the file (changes when
   * the game starts a new log). null if the log doesn't exist.
   */
  readGameLog(
    offset: number,
    maxBytes: number
  ): Promise<{ size: number; id?: string; bytes: Uint8Array } | null>
  /** Runs the inventory helper (tf-helper). code: helper exit code 1-5, 6 = unsupported OS; null = helper not found. */
  runInventoryHelper(): Promise<{ ok: true; json: string } | { ok: false; code: number | null }>
  /** WebSocket with custom headers (browsers can't set them, so Tauri does it in Rust). */
  openSocket(
    url: string,
    opts: { protocols?: string[]; headers?: Record<string, string> }
  ): PlatformSocket
}

let current: Platform | null = null

export function setPlatform(p: Platform): void {
  current = p
}

export function platform(): Platform {
  if (!current) throw new Error('Platform not set: call setPlatform() at startup first')
  return current
}

export async function readJson<T>(path: string): Promise<T | null> {
  const text = await platform().readText(path)
  return text === null ? null : (JSON.parse(text) as T)
}

export function writeJsonAtomic(path: string, value: unknown): Promise<void> {
  return platform().writeTextAtomic(path, JSON.stringify(value))
}
