import test from 'node:test'
import assert from 'node:assert/strict'
import { cachedLoad } from '../src/backend/cachedLoad.ts'

type Setup = {
  cache: ReturnType<typeof cachedLoad<string>>
  get: () => Promise<string>
  tick: (ms: number) => number
  downloads: () => number
  hold: (p: Promise<void>) => Promise<void>
}
const setup = (saved: { at: number; data: string } | null, fail: () => boolean): Setup => {
  let t = 1_000_000
  let downloads = 0
  let gate: Promise<void> = Promise.resolve()
  const cache = cachedLoad<string>({
    download: async () => {
      downloads++
      await gate
      if (fail()) throw new Error('offline')
      return 'fresh'
    },
    readSaved: () => saved,
    save: (s) => (saved = s),
    empty: 'empty',
    maxAge: 1000,
    now: () => t
  })
  return {
    cache,
    get: cache.load,
    tick: (ms: number) => (t += ms),
    downloads: () => downloads,
    hold: (p: Promise<void>) => (gate = p)
  }
}

test('shares one in-flight download and caches in memory', async () => {
  let release!: () => void
  const s = setup(null, () => false)
  s.hold(new Promise((r) => (release = r)))
  const [a, b] = [s.get(), s.get()]
  release()
  assert.deepEqual(await Promise.all([a, b]), ['fresh', 'fresh'])
  await s.get()
  assert.equal(s.downloads(), 1)
})

test('failure keeps the stale copy, retries after 1 hour', async () => {
  let down = true
  const s = setup({ at: 1_000_000 - 5000, data: 'stale' }, () => down)
  assert.equal(await s.get(), 'stale')
  assert.equal(await s.get(), 'stale')
  assert.equal(s.downloads(), 1)
  s.tick(60 * 60 * 1000 + 1)
  down = false
  assert.equal(await s.get(), 'fresh')
  assert.equal(s.downloads(), 2)
})

test('nothing saved and offline gives the empty value', async () => {
  const s = setup(null, () => true)
  assert.equal(await s.get(), 'empty')
})

test('accepts async readSaved and save', async () => {
  let saved: { at: number; data: string } | null = null
  const get = cachedLoad<string>({
    download: async () => 'fresh',
    readSaved: async () => saved,
    save: async (s) => {
      saved = s
    },
    empty: 'empty',
    maxAge: 1000
  })
  assert.equal(await get.load(), 'fresh')
  assert.equal(saved?.data, 'fresh')
})

test('nothing saved: failure returns empty and retries after 1 hour', async () => {
  let down = true
  const s = setup(null, () => down)
  assert.equal(await s.get(), 'empty')
  s.tick(60 * 60 * 1000 - 1)
  down = false
  assert.equal(await s.get(), 'empty')
  assert.equal(s.downloads(), 1)
  s.tick(2)
  assert.equal(await s.get(), 'fresh')
})

test('saved copy of another format version is ignored and downloaded again', async () => {
  const s = setup({ at: 1_000_000, data: 'old', v: 9 }, () => false)
  assert.equal(await s.get(), 'fresh')
  const ok = setup({ at: 1_000_000, data: 'kept', v: 1 }, () => false)
  assert.equal(await ok.get(), 'kept')
})

test('peek is null until loaded, then the data; update event fires on download', async () => {
  const s = setup(null, () => false)
  let events = 0
  s.cache.onUpdated(() => events++)
  assert.equal(s.cache.peek(), null)
  await s.get()
  assert.equal(s.cache.peek(), 'fresh')
  assert.equal(events, 1)
})

test('update event fires when the saved copy arrives after a null peek', async () => {
  const s = setup({ at: 1_000_000, data: 'saved', v: 1 }, () => false)
  let events = 0
  s.cache.onUpdated(() => events++)
  assert.equal(s.cache.peek(), null)
  await s.get()
  assert.equal(s.cache.peek(), 'saved')
  assert.equal(events, 1)
  const quiet = setup({ at: 1_000_000, data: 'saved', v: 1 }, () => false)
  let n = 0
  quiet.cache.onUpdated(() => n++)
  await quiet.get()
  assert.equal(n, 0)
})

test('a download that brings the same data fires no update event', async () => {
  const s = setup({ at: 1_000_000 - 5000, data: 'fresh', v: 1 }, () => false)
  let events = 0
  s.cache.onUpdated(() => events++)
  assert.equal(await s.get(), 'fresh')
  assert.equal(s.downloads(), 1)
  assert.equal(events, 0)
  const changed = setup({ at: 1_000_000 - 5000, data: 'old', v: 1 }, () => false)
  let n = 0
  changed.cache.onUpdated(() => n++)
  await changed.get()
  assert.equal(n, 1)
})

test('a source can retry sooner than the hour', async () => {
  let t = 1_000_000
  let down = true
  let downloads = 0
  const cache = cachedLoad<string>({
    download: async () => {
      downloads++
      if (down) throw new Error('offline')
      return 'fresh'
    },
    readSaved: () => ({ at: 0, data: 'saved' }),
    save: () => {},
    empty: 'empty',
    maxAge: 1000,
    retryAfter: 5 * 60 * 1000,
    now: () => t
  })
  assert.equal(await cache.load(), 'saved')
  t += 4 * 60 * 1000
  assert.equal(await cache.load(), 'saved')
  assert.equal(downloads, 1)
  t += 60 * 1000 + 1
  down = false
  assert.equal(await cache.load(), 'fresh')
  assert.equal(downloads, 2)
})
