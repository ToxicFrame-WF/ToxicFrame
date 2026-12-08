import { test } from 'node:test'
import assert from 'node:assert/strict'
import { matches, toNotify, ruleLabel } from '../src/renderer/src/fissureAlerts.ts'

const f = (o: Partial<WorldFissure>): WorldFissure => ({
  id: 'a',
  node: 'X',
  missionType: 'Capture',
  tier: 'Lith',
  expiry: new Date(2000).toISOString(),
  isHard: false,
  isStorm: false,
  ...o
})
const any = { kind: 'any', tier: '', mission: '' } as const

test('kinds', () => {
  assert.ok(matches({ ...any, kind: 'normal' }, f({})))
  assert.ok(!matches({ ...any, kind: 'normal' }, f({ isHard: true })))
  assert.ok(matches({ ...any, kind: 'hard' }, f({ isHard: true })))
  assert.ok(!matches({ ...any, kind: 'hard' }, f({ isHard: true, isStorm: true })))
  assert.ok(matches({ ...any, kind: 'storm' }, f({ isStorm: true })))
  assert.ok(matches(any, f({ isStorm: true })))
})

test('tier and mission, case-insensitive', () => {
  assert.ok(matches({ kind: 'any', tier: 'Lith', mission: 'capture' }, f({})))
  assert.ok(!matches({ kind: 'any', tier: 'Axi', mission: '' }, f({})))
})

test('fired and expired are skipped', () => {
  const list = [f({ id: 'a' }), f({ id: 'b' }), f({ id: 'c', expiry: new Date(500).toISOString() })]
  assert.deepEqual(
    toNotify([any], list, ['a'], 1000).map((x) => x.id),
    ['b']
  )
})

test('label', () => {
  assert.equal(
    ruleLabel({ kind: 'hard', tier: '', mission: 'Void Cascade' }),
    'Steel Path · any relic · Void Cascade'
  )
  // a storm's mission is always 'Void Storm': no mission part
  assert.equal(ruleLabel({ kind: 'storm', tier: 'Axi', mission: '' }), 'Void Storm · Axi')
})
