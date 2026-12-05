// "ChatRedux.lua: ChatRedux::AddTab: Adding tab with channel name: FSomePlayer to index 3"
// Private chats use an "F" prefix; H_, Q_, R_, S..., C... are other channels and are ignored.
export const CHAT_TAB = /ChatRedux::AddTab: Adding tab with channel name: F(\S+) to index/

export function chatPlayerFromLine(line: string): string | null {
  return CHAT_TAB.exec(line)?.[1] ?? null
}

// A whisper you start opens its tab and selects it at once ("Chat: Filters for F<name>:" within
// ~0.01 s); one from someone else opens the tab in the background (selected 2 s+ later, if ever).
// Seen in a real log on 2026-12-04: 7 own whispers, 9 incoming. A tab is reported once the log has
// run SELECT_WINDOW past it unselected.
// shortcut: needs a later log line to report the tab; the game logs constantly while running.
const SELECT_WINDOW = 0.5 // seconds of log time
const TIME = /^(\d+\.\d+) /
const SELECTED = /Chat: Filters for F(\S+):/
// the game puts a private-use glyph (platform icon) after some names
const plain = (name: string): string => name.replace(/\p{Co}/gu, '')

export interface ChatScan {
  pending: [string, number][] // tab opened: player, log time
}
export const NEW_CHAT_SCAN: ChatScan = { pending: [] }

export function scanChats(text: string, state: ChatScan): { incoming: string[]; state: ChatScan } {
  let pending = [...state.pending]
  const incoming: string[] = []
  for (const line of text.split('\n')) {
    const t = Number(TIME.exec(line)?.[1] ?? NaN)
    if (Number.isNaN(t)) continue
    // report tabs unselected for SELECT_WINDOW first: a later selection is me reading it
    pending = pending.filter(([p, at]) => {
      if (t - at <= SELECT_WINDOW) return true
      incoming.push(p)
      return false
    })
    const opened = chatPlayerFromLine(line)
    if (opened) pending.push([plain(opened), t])
    const selected = SELECTED.exec(line)?.[1]
    if (selected) pending = pending.filter(([p]) => p !== plain(selected))
  }
  return { incoming, state: { pending } }
}
