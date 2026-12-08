// Watches Warframe's EE.log and refreshes the inventory when a loading screen finishes, the same
// moment AlecaFrame updates. The game writes "ExitState: Loading" when a load completes; we read
// only newly-appended bytes, never the whole file, and debounce so one load triggers one refresh.

import { platform } from './platform/platform'
import { NEW_CHAT_SCAN, scanChats, type ChatScan } from './chatParse'
import { arbiAbandon, arbiLine, arbiReplay, arbiReset } from './arbiTracker'
import { gameEventFromLine, type GameEvent } from './gameEvents'
import { archimedeaLine, NEW_ARCHIMEDEA_SCAN, type ArchimedeaRun } from './archimedeaParse'
import { isWarframeRunning } from './gameProcess'
import { getNotifyConfig, notify } from './notify'
import { NEW_SCAN, scanTrades, type LoggedTrade, type ScanState } from './tradeParse'

const MARKER = 'ExitState: Loading'
// "Logged in Cerberus2077" (a platform glyph may follow the name)
const LOGIN = /Logged in ([^\s(]+)/g
const DEBOUNCE_MS = 3000
const MIN_GAP_MS = 20_000 // never auto-refresh more often than this
const POLL_MS = 500 // a size check; the overlays must react quickly

// Who answers "is Warframe in front"; set by backend.ts
let foreground: () => Promise<boolean> = async () => false
export const setForegroundCheck = (fn: () => Promise<boolean>): void => {
  foreground = fn
}

const MAX_CHUNK = 16 * 1024 * 1024

let position = 0
let fileId = '' // inode + creation time of the log we are reading
let tradeScan: ScanState = NEW_SCAN
let chatScan: ChatScan = NEW_CHAT_SCAN
let onTrade: (t: LoggedTrade) => void = () => {}
export const setTradeHandler = (fn: (t: LoggedTrade) => void): void => {
  onTrade = fn
}
let onGameEvent: (e: GameEvent) => void = () => {}
export const setGameEventHandler = (fn: (e: GameEvent) => void): void => {
  onGameEvent = fn
}
// Archimedea runs that finished while the app watched (or in the log tail read at launch), newest last.
// shortcut: in memory, stamped when read; a run replayed at launch from a game session that crossed
// the weekly reset lands in the new week. Rare; fix if it happens.
const archRuns: (ArchimedeaRun & { at: number })[] = []
let archScan = NEW_ARCHIMEDEA_SCAN
export const getArchimedeaRuns = (): (ArchimedeaRun & { at: number })[] => archRuns
function archLine(line: string): void {
  const r = archimedeaLine(archScan, line)
  archScan = r.scan
  if (!r.done) return
  archRuns.push({ ...r.done, at: Date.now() })
  platform().emit('weekly:archimedea', archRuns)
}
let partial = new Uint8Array(0) // an unfinished last line, as bytes: a letter may be split across reads
let debounce: ReturnType<typeof setTimeout> | null = null
let lastRun = 0
let watched = false
let busy = false
let timer: ReturnType<typeof setInterval> | undefined

// What the log tells us about the game, shown in the sidebar profile.
export interface GameInfo {
  accountName?: string
  lastLoadAt?: number // when the last loading screen finished (this app session)
}
const info: GameInfo = {}
export const getGameInfo = (): GameInfo => ({ ...info })

const CHAT_DEDUPE_MS = 2 * 60_000
const chatSeen = new Map<string, number>()

async function noteChat(player: string): Promise<void> {
  const now = Date.now()
  if (now - (chatSeen.get(player) ?? 0) < CHAT_DEDUPE_MS) return
  chatSeen.set(player, now)
  const cfg = getNotifyConfig()
  if (cfg.chatOnlyBackground && (await foreground())) return
  notify({
    kind: 'chat',
    title: 'New in-game message',
    body: `From ${player}`,
    discord: cfg.templates.chat.replaceAll('<PLAYER_NAME>', player)
  })
}

function noteLogin(text: string): boolean {
  let name: string | undefined
  for (const m of text.matchAll(LOGIN)) name = m[1]
  // drop private-use glyphs (platform icons) the game appends to names
  name = name?.replace(/[\uE000-\uF8FF]/g, '').trim()
  if (!name || name === info.accountName) return false
  info.accountName = name
  return true
}

const REPLAY_BYTES = 4 * 1024 * 1024
const utf8 = new TextDecoder()

// Reads bytes appended since the last check: notes a login and reports whether a load completed.
async function readNew(onInfo: () => void): Promise<boolean> {
  let r
  try {
    r = await platform().readGameLog(position, MAX_CHUNK)
  } catch {
    return false
  }
  if (!r) return false
  // a restarted game makes a new file, which can already be longer than our old position
  if (r.size < position || (fileId && r.id && r.id !== fileId)) {
    position = 0
    partial = new Uint8Array(0)
    tradeScan = NEW_SCAN
    chatScan = NEW_CHAT_SCAN
    arbiReset()
    return false // the new file is read from its start on the next poll
  }
  if (r.id) fileId = r.id
  if (!r.bytes.length) return false
  position += r.bytes.length
  const all = new Uint8Array(partial.length + r.bytes.length)
  all.set(partial)
  all.set(r.bytes, partial.length)
  const cut = all.lastIndexOf(0x0a) + 1 // decode whole lines only
  partial = all.slice(cut)
  const text = utf8.decode(all.subarray(0, cut))
  const scan = scanTrades(text, tradeScan)
  tradeScan = scan.state
  for (const t of scan.done) onTrade(t)
  const chats = scanChats(text, chatScan)
  chatScan = chats.state
  for (const player of chats.incoming) void noteChat(player)
  for (const line of text.split('\n')) {
    const ev = gameEventFromLine(line)
    if (ev) onGameEvent(ev)
    arbiLine(line)
    archLine(line)
  }
  const loaded = text.includes(MARKER)
  if (loaded) info.lastLoadAt = Date.now()
  if (noteLogin(text) || loaded) onInfo()
  return loaded
}

export async function startInventoryAutoRefresh(
  onLoadComplete: () => void,
  onInfo: () => void = () => {}
): Promise<void> {
  if (watched) return
  watched = true

  // Start at the current end of the file so old lines don't trigger a refresh on launch.
  // The account name is logged once at login, so read it from what is already in the log.
  try {
    const end = await platform().readGameLog(0, 0)
    position = end?.size ?? 0
    partial = new Uint8Array(0)
    fileId = end?.id ?? ''
    if (end && position) {
      // the login line is near the start; the whole log can be tens of MB
      const head = await platform().readGameLog(0, Math.min(position, 512 * 1024))
      if (head) noteLogin(utf8.decode(head.bytes))
      // only the tail: a run in progress is recent, and the log can be tens of MB
      const from = Math.max(0, position - REPLAY_BYTES)
      const tail = await platform().readGameLog(from, position - from)
      if (tail) {
        let text = utf8.decode(tail.bytes)
        if (from > 0) text = text.slice(text.indexOf('\n') + 1) // the first line is cut
        for (const line of text.split('\n')) archLine(line)
        const open = arbiReplay(text)
        if (open)
          void isWarframeRunning().then(
            (up) => (up ? undefined : arbiAbandon(open)),
            () => {}
          )
      }
    }
  } catch {
    position = 0
  }

  // a plain timer, not watchFile: that relies on the path's size/mtime, which can lag on Windows
  timer = setInterval(() => {
    if (busy) return
    busy = true
    void readNew(onInfo)
      .then((loaded) => {
        if (!loaded) return
        if (debounce) clearTimeout(debounce)
        // too soon after the last refresh: delay it until the gap is up instead of dropping it
        const wait = Math.max(DEBOUNCE_MS, lastRun + MIN_GAP_MS - Date.now())
        debounce = setTimeout(() => {
          debounce = null
          lastRun = Date.now()
          onLoadComplete()
        }, wait)
      })
      .finally(() => (busy = false))
  }, POLL_MS)
}

export function stopInventoryAutoRefresh(): void {
  if (timer) clearInterval(timer)
  timer = undefined
  watched = false
  if (debounce) {
    clearTimeout(debounce)
    debounce = null
  }
}
