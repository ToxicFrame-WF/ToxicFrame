import test from 'node:test'
import assert from 'node:assert/strict'
import { appendCapped, TRACE_CAP, traceLine } from '../src/backend/overlayTrace.ts'

const base = { at: new Date('2026-01-02T03:04:05.000Z'), hint: null, prev: 'none', misses: 0 }

test('trace line formats colours, screen, hint, prev, misses and outcome', () => {
  const l = traceLine({
    ...base,
    colors: { a: [1.4, 2, 255], b: undefined },
    screen: 'picker',
    hint: 'rewards',
    misses: 2,
    outcome: 'opened recommend'
  })
  assert.equal(
    l,
    '2026-01-02T03:04:05.000Z colors[a=1,2,255 b=-] screen=picker hint=rewards prev=none misses=2 -> opened recommend'
  )
})

test('trace line carries each outcome reason and works without colours', () => {
  for (const outcome of [
    'skipped: setup not done',
    'skipped: all overlay prefs off',
    'skipped: panel has the mouse',
    'Warframe not foreground: tabbed-out kept',
    'unreadable frame: within the miss allowance',
    'reward screen without the log hint'
  ]) {
    const l = traceLine({ ...base, outcome })
    assert.ok(l.endsWith(`-> ${outcome}`))
    assert.ok(l.includes('colors[-] screen=- hint=-'))
  }
})

test('the trace file is cleared past 1 MB, kept below', () => {
  assert.equal(appendCapped('a\n', 'b'), 'a\nb\n')
  assert.equal(appendCapped('x'.repeat(TRACE_CAP + 1), 'b'), 'b\n')
})
