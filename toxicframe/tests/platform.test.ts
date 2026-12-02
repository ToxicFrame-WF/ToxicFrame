import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  platform,
  readJson,
  setPlatform,
  writeJsonAtomic
} from '../src/backend/platform/platform.ts'
import type { Platform } from '../src/backend/platform/platform.ts'
import { wfmFetch, wfmUserAgent } from '../src/backend/wfm.ts'

const files = new Map<string, string>()
const hits: { at: number; ua: string | null; credentials?: string }[] = []
let nextResponse: () => Response = () => new Response('ok')

const fake: Platform = {
  appVersion: '9.9.9',
  dataPath: (...p) => '/data/' + p.join('/'),
  readText: async (p) => files.get(p) ?? null,
  writeTextAtomic: async (p, t) => void files.set(p, t),
  exists: async (p) => files.has(p),
  modifiedAt: async (p) => (files.has(p) ? 1 : null),
  remove: async (p) => void files.delete(p),
  list: async (d) => [...files.keys()].filter((k) => k.startsWith(d + '/')),
  fetch: async (_url, init) => {
    hits.push({
      at: Date.now(),
      ua: new Headers(init?.headers).get('User-Agent'),
      credentials: init?.credentials
    })
    return nextResponse()
  },
  emit: () => {},
  notify: () => {},
  openSocket: () => ({ send: () => {}, close: () => {} }),
  focusMain: () => {},
  isProcessRunning: async () => false
}

test('platform() throws before setPlatform', () => {
  assert.throws(() => platform(), /Platform not set/)
  assert.throws(() => wfmUserAgent(), /Platform not set/)
})

test('readJson / writeJsonAtomic round-trip', async () => {
  setPlatform(fake)
  assert.equal(await readJson('/data/x.json'), null)
  await writeJsonAtomic('/data/x.json', { a: [1, 2], b: 'c' })
  assert.deepEqual(await readJson('/data/x.json'), { a: [1, 2], b: 'c' })
})

// mock clock: exact spacing, no flakes on a busy machine. Start past any slot reserved by
// earlier calls (wfm.ts keeps the next free slot in module state).
const flush = (): Promise<void> => new Promise((r) => setImmediate(r))

test('wfmFetch: User-Agent, credentials omit, 400 ms spacing', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() + 60_000 })
  hits.length = 0
  const both = Promise.all([wfmFetch('https://a'), wfmFetch('https://b')])
  await flush()
  assert.equal(hits.length, 1)
  t.mock.timers.tick(399)
  await flush()
  assert.equal(hits.length, 1, 'second call must wait the full 400 ms')
  t.mock.timers.tick(1)
  await both
  assert.equal(hits[1].at - hits[0].at, 400)
  assert.match(hits[0].ua ?? '', /^ToxicFrame\/9\.9\.9 /)
  assert.equal(hits[0].credentials, 'omit')
})

test('wfmFetch: 429 Retry-After delays the next call by that long', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() + 120_000 })
  hits.length = 0
  nextResponse = () => new Response('', { status: 429, headers: { 'Retry-After': '1' } })
  await wfmFetch('https://a')
  nextResponse = () => new Response('ok')
  const second = wfmFetch('https://b')
  t.mock.timers.tick(999)
  await flush()
  assert.equal(hits.length, 1, 'must wait out Retry-After')
  t.mock.timers.tick(1)
  await second
  assert.equal(hits[1].at - hits[0].at, 1000)
})

test('prefs and trade log: writes before load never clobber the files', async () => {
  setPlatform(fake)
  files.set('/data/app-prefs.json', JSON.stringify({ menuScale: 77, closeWarning: true }))
  files.set('/data/trade-log.json', JSON.stringify([{ at: 1 }]))
  const prefs = await import('../src/backend/appPrefs.ts')
  const log = await import('../src/backend/tradeLog.ts')
  prefs.setPrefs({ dealAlert: 5 }) // before loadPrefs()
  const saving = log.saveTrade({ at: 2 } as never) // before loadTradeLog()
  assert.equal(files.get('/data/app-prefs.json')?.includes('77'), true) // nothing written yet
  await prefs.loadPrefs()
  await prefs.flushPrefs()
  assert.deepEqual(JSON.parse(files.get('/data/app-prefs.json')!).menuScale, 77)
  assert.equal(prefs.getPrefs().dealAlert, 5)
  assert.equal(prefs.getPrefs().closeWarning, true)
  assert.equal(await saving, true)
  assert.deepEqual(
    JSON.parse(files.get('/data/trade-log.json')!).map((t: { at: number }) => t.at),
    [1, 2]
  )
})
