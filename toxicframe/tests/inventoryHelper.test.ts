import { test } from 'node:test'
import assert from 'node:assert/strict'
import { helperErrorMessage } from '../src/backend/helperErrors.ts'

test('helper exit codes map to messages', () => {
  assert.equal(helperErrorMessage(1), 'Warframe is not running.')
  assert.match(helperErrorMessage(5), /network/)
  assert.match(helperErrorMessage(6), /only supported on Windows/)
  assert.match(helperErrorMessage(null), /cargo build --release/)
  assert.equal(helperErrorMessage(0), 'The inventory helper failed.')
  assert.equal(helperErrorMessage(7), 'The inventory helper failed.')
})
