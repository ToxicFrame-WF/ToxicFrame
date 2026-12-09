import { test } from 'node:test'
import assert from 'node:assert/strict'
import { patternsFor, rewardMatches, rewardsToNotify } from '../src/renderer/src/rewardAlerts.ts'

const cfg = { notify: true, catalysts: true, reactors: true, exilus: true, parts: [] as string[] }
const e = (id: string, ...rewards: string[]): RewardEntry =>
  ({ id, title: `T ${id}`, rewards }) as unknown as RewardEntry

test('patterns', () => {
  const hit = (c: typeof cfg, s: string): boolean => patternsFor(c).some((p) => p.test(s))
  assert.ok(hit(cfg, '1 Orokin Catalyst Blueprint'))
  assert.ok(hit(cfg, 'Orokin Reactor'))
  assert.ok(hit(cfg, 'Exilus Adapter'))
  assert.ok(hit(cfg, 'Exilus Warframe Adapter'))
  assert.ok(hit(cfg, 'Exilus Weapon Adapter'))
  assert.ok(!hit({ ...cfg, catalysts: false, reactors: false, exilus: false }, 'Orokin Reactor'))
  assert.ok(hit({ ...cfg, parts: ['Soma Prime Barrel'] }, 'soma prime barrel'))
  const rx = { ...cfg, catalysts: false, reactors: false, exilus: false, parts: ['A.B (x)'] }
  assert.ok(hit(rx, 'A.B (x)'))
  assert.ok(!hit(rx, 'AxB (x)'))
})

test('matches lists only hits', () => {
  const m = rewardMatches([e('1', 'Orokin Reactor', 'Credits'), e('2', 'Credits')], cfg)
  assert.deepEqual(
    m.map((x) => x.hits),
    [['Orokin Reactor']]
  )
})

test('first run records without alert', () => {
  const r = rewardsToNotify([e('1', 'Orokin Reactor')], cfg, null)
  assert.equal(r.notify.length, 0)
  assert.deepEqual(r.seen, ['1'])
})

test('new entry notifies once, not after restart', () => {
  const list = [e('1', 'Orokin Reactor'), e('2', 'Orokin Catalyst')]
  const a = rewardsToNotify(list, cfg, ['1'])
  assert.deepEqual(
    a.notify.map((m) => m.entry.id),
    ['2']
  )
  assert.equal(rewardsToNotify(list, cfg, a.seen).notify.length, 0)
})

test('notify off records, nothing announced later', () => {
  const list = [e('1', 'Orokin Reactor')]
  const off = rewardsToNotify(list, { ...cfg, notify: false }, [])
  assert.equal(off.notify.length, 0)
  assert.equal(rewardsToNotify(list, cfg, off.seen).notify.length, 0)
})

test('pruned id can alert again', () => {
  const gone = rewardsToNotify([], cfg, ['1'])
  assert.deepEqual(gone.seen, [])
  assert.equal(rewardsToNotify([e('1', 'Orokin Reactor')], cfg, gone.seen).notify.length, 1)
})
