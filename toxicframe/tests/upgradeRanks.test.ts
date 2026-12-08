import test from 'node:test'
import assert from 'node:assert/strict'
import { aggregateUpgrades, splitByRank } from '../src/renderer/src/hooks/upgradeRanks.ts'

test('raw stack and ranked copies split per rank, totals unchanged', () => {
  const eq = new Map([['a1', new Set(['Excalibur'])]])
  const agg = aggregateUpgrades(
    [{ ItemType: 'Flow', ItemCount: 2 }],
    [
      { ItemType: 'Flow', ItemId: { $oid: 'a1' }, UpgradeFingerprint: '{"lvl":10}' },
      { ItemType: 'Flow', UpgradeFingerprint: 'broken' },
      { ItemType: 'Flow' }
    ],
    eq
  )
  const a = agg.get('Flow')!
  assert.equal(a.count, 5)
  assert.equal(a.rank, 10)
  assert.deepEqual(
    splitByRank('Flow', a).map((r) => [r.key, r.rank, r.count, r.inUse]),
    [
      ['Flow#0', 0, 4, 0],
      ['Flow#10', 10, 1, 1]
    ]
  )
})

test('ranked arcane counts as one', () => {
  const agg = aggregateUpgrades(
    [{ ItemType: 'Energize', ItemCount: 3 }],
    [{ ItemType: 'Energize', UpgradeFingerprint: '{"lvl":5}' }],
    new Map()
  )
  assert.deepEqual(
    splitByRank('Energize', agg.get('Energize')!).map((r) => [r.rank, r.count]),
    [
      [0, 3],
      [5, 1]
    ]
  )
})
