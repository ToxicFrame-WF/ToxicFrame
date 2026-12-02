import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  expectedVitus,
  NO_BOOSTS,
  NO_FILTER,
  pickRuns,
  spawnRate,
  usualFor,
  vsUsual,
  type RunFilter
} from '../src/renderer/src/arbiFormat.ts'
import type { ArbiRun } from '../src/renderer/src/api.d.ts'

test('spawn rate averages the last 90 s, or what the run has so far', () => {
  const pts = spawnRate([5_000, 15_000, 65_000, 66_000, 67_000, 100_000, 119_000], 0, 120_000)
  assert.deepEqual(pts[0], [30, 4]) // 2 drones in the first 30 s
  assert.deepEqual(pts[1], [60, 2]) // still 2 in the first minute
  assert.deepEqual(pts[3], [120, (5 / 90) * 60]) // the last 90 s (30-120 s) hold 5
})

const run = (o: object): ArbiRun => ({
  id: 'x',
  node: 'SolNode64',
  name: 'Umbriel (Uranus)',
  mode: 'MT_TERRITORY',
  role: 'host',
  startedAt: 0,
  durationSec: 600,
  rotations: 2,
  drones: 50,
  completed: true,
  vitus: 5,
  ...o
})

test('your usual prefers the same node, then the same mode, and skips short or other-role runs', () => {
  const cur = run({ id: 'now' })
  const saved = [
    run({ id: 'a', drones: 40, vitus: 4 }), // 10 min, same node
    run({ id: 'b', drones: 80, vitus: 8 }), // 10 min, same node
    run({ id: 'c', durationSec: 120 }), // too short
    run({ id: 'd', role: 'client' }), // other role
    run({ id: 'e', node: 'SolNode1', drones: 999 }) // same mode, other node: not used while the node has runs
  ]
  const u = usualFor(saved, cur)!
  assert.equal(u.where, 'Umbriel (Uranus)')
  assert.equal(u.runs, 2)
  assert.equal(u.dronesPerMin, 6) // 120 drones in 20 min
  // 2 rotations (1 + 0.21 each) + 6% of 120 drones = 12.04 Vitus in 20 min
  assert.equal(Math.round(u.vitusPerHour * 100) / 100, 36.12)
  assert.equal(usualFor([run({ id: 'e', node: 'SolNode1' })], cur)!.where, 'Interception')
  assert.equal(usualFor([], cur), null)
})

test('the usual curve averages the runs that kept drone times', () => {
  const u = usualFor(
    [
      run({ id: 'a', droneTimes: [10_000] }),
      run({ id: 'b', droneTimes: [10_000, 20_000, 25_000] })
    ],
    run({ id: 'now' })
  )!
  assert.deepEqual(u.curve[0], [30, 4]) // 1 and 3 drones in the first 30 s: 2 and 6 per min
})

test('vs your usual', () => {
  assert.equal(vsUsual(5.6, 5), '+12% vs your usual')
  assert.equal(vsUsual(4.6, 5), '−8% vs your usual')
  assert.equal(vsUsual(5, undefined), null)
})

test('run history filters combine, and sorts order the rest', () => {
  const DAY = 86_400_000
  const now = 100 * DAY
  const runs = [
    run({ id: 'a', startedAt: now - 1 * DAY, durationSec: 600, vitus: 10 }),
    run({ id: 'b', startedAt: now - 20 * DAY, durationSec: 3600, vitus: 20, completed: false }),
    run({
      id: 'c',
      startedAt: now - 2 * DAY,
      name: 'Draco (Ceres)',
      mode: 'MT_SURVIVAL',
      role: 'client'
    })
  ]
  const ids = (r: ArbiRun[]): string => r.map((x) => x.id).join('')
  assert.equal(ids(pickRuns(runs, '', NO_FILTER, 'new', now)), 'acb')
  assert.equal(ids(pickRuns(runs, '', NO_FILTER, 'old', now)), 'bca')
  assert.equal(ids(pickRuns(runs, '', NO_FILTER, 'rate', now)), 'acb') // 60, 30 and 20 an hour
  assert.equal(ids(pickRuns(runs, 'survival', NO_FILTER, 'new', now)), 'c')
  const f = (o: Partial<RunFilter>): string =>
    ids(pickRuns(runs, '', { ...NO_FILTER, ...o }, 'new', now))
  assert.equal(f({ days: '7' }), 'ac')
  assert.equal(f({ outcome: 'left' }), 'b')
  assert.equal(f({ role: 'host', days: '7' }), 'a')
  assert.equal(f({ node: 'Draco (Ceres)' }), 'c')
})

test('expected Vitus: rotations with their table roll, drones with boosters', () => {
  const r = { rotations: 13, drones: 259 } // the real Umbriel run: 30 Vitus actually dropped
  const round = (n: number): number => Math.round(n * 100) / 100
  // 13 + 10 A/B rolls at 0.21 + 3 C rolls at 0.30 + 259 x 6%
  assert.equal(round(expectedVitus(r, NO_BOOSTS).mean), 31.54)
  assert.equal(round(expectedVitus(r, { ...NO_BOOSTS, amount: true }).mean), 47.08)
  assert.equal(round(expectedVitus(r, { ...NO_BOOSTS, chance: true }).mean), 47.08)
  const all = expectedVitus(r, { amount: true, chance: true, blessing: true, retriever: true })
  assert.equal(round(all.mean), 98.52) // 6% x 2.25 chance, x 2 x 1.18 amount
  assert.ok(all.lo < all.mean && all.mean < all.hi)
  assert.equal(expectedVitus({ rotations: null, drones: 0 }, NO_BOOSTS).mean, 0)
})
