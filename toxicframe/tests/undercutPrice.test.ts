import { test } from 'node:test'
import assert from 'node:assert/strict'
import { raiseTarget, undercutTarget } from '../src/renderer/src/undercutPrice.ts'

test('undercutTarget', () => {
  assert.equal(undercutTarget(40, 0), 40)
  assert.equal(undercutTarget(40, 10), 36)
  assert.equal(undercutTarget(10, 1), 9) // at least 1p under
  assert.equal(undercutTarget(40, 10, 38), 38) // floor respected
  assert.equal(undercutTarget(1, 10), 1)
})

test('raiseTarget', () => {
  assert.equal(raiseTarget(15, 18, 0), 17)
  assert.equal(raiseTarget(14, 18, 10), 16)
  assert.equal(raiseTarget(15, 18, 10), null) // gain under 2p
  assert.equal(raiseTarget(16, 18, 0), null)
  assert.equal(raiseTarget(20, 18, 0), null)
})
