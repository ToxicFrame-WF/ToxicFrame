import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shortCache } from '../src/backend/shortCache.ts'

test('shortCache shares an answer within the window and asks again after it', async () => {
  let t = 0
  let calls = 0
  const get = shortCache(
    async () => ++calls,
    1000,
    () => t
  )
  assert.equal(await get(), 1)
  t = 999
  assert.equal(await get(), 1)
  t = 1000
  assert.equal(await get(), 2)
})
