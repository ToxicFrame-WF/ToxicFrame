import { test } from 'node:test'
import assert from 'node:assert/strict'
import { latestFirst } from '../src/renderer/src/tradeStats.ts'

test('latestFirst puts the newest trade first and untimed rows last', () => {
  const rows = [{ n: 'a', last: 5 }, { n: 'b' }, { n: 'c', last: 9 }]
  assert.deepEqual(
    rows.sort(latestFirst).map((r) => r.n),
    ['c', 'a', 'b']
  )
})
