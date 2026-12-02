import test from 'node:test'
import assert from 'node:assert/strict'
import { cachedLoad } from '../src/backend/cachedLoad.ts'

type Setup = {
  get: () => Promise<string>
  tick: (ms: number) => number
  downloads: () => number
  hold: (p: Promise<void>) => Promise<void>
}
const setup = (saved: { at: number; data: string } | null, fail: () => boolean): Setup => {
  let t = 1_000_000
  let downloads = 0
  let gate: Promise<void> = Promise.resolve()
  const get = cachedLoad<string>({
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
    backoff: 100,
    now: () => t
  })
  return {
    get,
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

test('failure backs off, keeps the stale copy, retries after the backoff', async () => {
  let down = true
  const s = setup({ at: 1_000_000 - 5000, data: 'stale' }, () => down)
  assert.equal(await s.get(), 'stale')
  assert.equal(await s.get(), 'stale')
  assert.equal(s.downloads(), 1)
  s.tick(101)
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
    maxAge: 1000,
    backoff: 100
  })
  assert.equal(await get(), 'fresh')
  assert.equal(saved?.data, 'fresh')
})
