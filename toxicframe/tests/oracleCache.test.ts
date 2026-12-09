import test from 'node:test'
import assert from 'node:assert/strict'
import { cachedLoad, RETRY_AFTER } from '../src/backend/cachedLoad.ts'
import { conquestTexts } from '../src/backend/worldMath.ts'

test('an empty oracle dictionary counts as a failed download', () => {
  assert.throws(() => conquestTexts({}), /no texts/)
  assert.throws(() => conquestTexts({ '/Lotus/Other': 'x' }), /no texts/)
  assert.deepEqual(conquestTexts({ '/Lotus/Conquest/A': 'a', '/Lotus/B': 'b' }), {
    '/Lotus/Conquest/A': 'a'
  })
})

test('failed oracle or names download keeps the saved copy and retries after 1 hour', async () => {
  let t = 1_000_000
  let downloads = 0
  let saves = 0
  const cache = cachedLoad<{ os: string }>({
    download: async () => {
      downloads++
      throw new Error('offline')
    },
    readSaved: () => ({ at: 0, data: { os: 'saved' } }),
    save: () => void saves++,
    empty: { os: '' },
    maxAge: 5 * 60 * 1000,
    now: () => t
  })
  assert.equal((await cache.load()).os, 'saved')
  await cache.load()
  assert.equal(downloads, 1)
  t += RETRY_AFTER + 1
  assert.equal((await cache.load()).os, 'saved')
  assert.equal(downloads, 2)
  assert.equal(saves, 0)
})
