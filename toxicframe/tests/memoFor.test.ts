import test from 'node:test'
import assert from 'node:assert/strict'
import { memoFor } from '../src/backend/memoFor.ts'

test('memoFor shares one run until the ttl passes, then runs again', async () => {
  let t = 0
  let runs = 0
  const get = memoFor(
    async () => ++runs,
    1000,
    () => t
  )
  assert.equal(await get(), 1)
  t = 999
  assert.equal(await get(), 1)
  t = 1000
  assert.equal(await get(), 2)
  assert.equal(runs, 2)
})

test('memoFor does not remember a failure', async () => {
  let runs = 0
  const get = memoFor(async () => {
    if (++runs === 1) throw new Error('offline')
    return runs
  }, 1000)
  await assert.rejects(get())
  assert.equal(await get(), 2)
})
