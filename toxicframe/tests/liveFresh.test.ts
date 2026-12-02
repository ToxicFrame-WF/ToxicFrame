import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isFresh, LIVE_FRESH_MS } from '../src/renderer/src/marketTools.ts'

test('isFresh: recent, stale and missing timestamps', () => {
  const now = 10_000_000_000
  assert.equal(isFresh(now - 60_000, now), true)
  assert.equal(isFresh(now - LIVE_FRESH_MS, now), true)
  assert.equal(isFresh(now - 1444 * 60_000, now), false)
  assert.equal(isFresh(undefined, now), false)
})
