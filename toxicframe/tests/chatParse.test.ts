import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scanChats, NEW_CHAT_SCAN } from '../src/backend/chatParse.ts'

const G = String.fromCodePoint(0xe000) // the game's platform glyph after names
const tab = (t: string, n: string): string =>
  `${t} Script [Info]: ChatRedux.lua: ChatRedux::AddTab: Adding tab with channel name: F${n}${G} to index 6`
const sel = (t: string, n: string): string =>
  `${t} Script [Info]: ChatRedux.lua: Chat: Filters for F${n}${G}:`

// shapes from a real EE.log (2026-12-04), names changed
test('only whispers from others are reported, once the log has moved on', () => {
  const lines = [
    tab('332.299', 'Buyer'), // someone whispers me: tab opens in the background
    tab('1187.950', 'Seller'), // I whisper a seller: the tab is selected at once
    sel('1187.950', 'Seller'),
    `1188.047 Net [Info]: IRC out: PRIVMSG Seller${G} :Hi! I want to buy`,
    tab('2172.154', 'Late'), // selected by me 2 s later: still incoming
    sel('2174.300', 'Late'),
    '2199.000 Sys [Info]: something'
  ]
  const a = scanChats(lines.slice(0, 1).join('\n'), NEW_CHAT_SCAN)
  assert.deepEqual(a.incoming, []) // not reported until a later log line
  const b = scanChats(lines.slice(1).join('\r\n'), a.state)
  assert.deepEqual(b.incoming, ['Buyer', 'Late'])
  assert.deepEqual(b.state.pending, [])
})
