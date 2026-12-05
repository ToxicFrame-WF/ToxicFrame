import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSocketStatus, parseUserStatus } from '../src/backend/wfmStatusParse.ts'

test('parseUserStatus reads data.status', () => {
  assert.equal(parseUserStatus({ data: { status: 'ingame', slug: 'x' }, error: null }), 'ingame')
  assert.equal(parseUserStatus({ data: { status: 'offline' } }), 'offline')
})
test('parseUserStatus rejects unknown or missing', () => {
  assert.equal(parseUserStatus({ data: {} }), null)
  assert.equal(parseUserStatus({ data: { status: 'away' } }), null)
  assert.equal(parseUserStatus(null), null)
})

test('parseSocketStatus reads the pushed status event', () => {
  const m = {
    route: '@wfm|event/status/set',
    payload: { status: 'invisible', statusSetAt: '2026-12-05T12:21:21Z' }
  }
  assert.equal(parseSocketStatus(m), 'invisible')
  assert.equal(parseSocketStatus({ route: '@wfm|cmd/auth/signIn:ok' }), null)
  assert.equal(parseSocketStatus({ route: '@wfm|event/status/set', payload: {} }), null)
})
