import test from 'node:test'
import assert from 'node:assert/strict'
import { shared } from '../src/backend/shared.ts'

test('concurrent calls share one run, a failure is retried', async () => {
  let runs = 0
  const f = shared(async (fail: boolean) => {
    runs++
    await new Promise((r) => setTimeout(r, 5))
    if (fail) throw new Error('x')
    return runs
  })
  const [a, b] = await Promise.all([f(false), f(false)])
  assert.equal(runs, 1)
  assert.equal(a, b)
  await assert.rejects(f(true))
  assert.equal(await f(false), 3)
})
