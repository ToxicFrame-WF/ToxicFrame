import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  lowerBaseline,
  newCopies,
  newItemGroup,
  newItemHidden,
  ownedCounts,
  resourceGainText,
  resourceSub,
  resourceTracked,
  RIVEN_MARK,
  seedBaseline,
  seedRivens,
  shardSub
} from '../src/renderer/src/newItems.ts'

const row = (o: object): { kind: string; name: string; isPrime: boolean } => ({
  kind: 'mod',
  name: 'X',
  isPrime: false,
  ...o
})

test('newItemGroup per group', () => {
  assert.deepEqual(newItemGroup(row({ kind: 'relic', name: 'Axi A1 Intact' })), {
    group: 'relic',
    sub: 'Axi'
  })
  assert.deepEqual(newItemGroup(row({ kind: 'relic', name: 'Requiem I Intact' })), {
    group: 'relic',
    sub: 'Requiem'
  })
  assert.deepEqual(newItemGroup(row({ rarity: 'Rare' })), { group: 'mod', sub: 'Rare' })
  assert.deepEqual(newItemGroup(row({ kind: 'arcane', rarity: 'Legendary' })), {
    group: 'arcane',
    sub: 'Legendary'
  })
  assert.deepEqual(newItemGroup(row({ kind: 'part', isPrime: true })), {
    group: 'part',
    sub: 'Prime'
  })
  assert.deepEqual(newItemGroup(row({ kind: 'part' })), { group: 'part', sub: 'Non-Prime' })
  assert.deepEqual(newItemGroup(row({ kind: 'misc', group: 'Fish' })), {
    group: 'misc',
    sub: 'Fish'
  })
  assert.deepEqual(newItemGroup(row({ kind: 'misc' })), { group: 'misc', sub: 'Other' })
})

test('resources are classified and can be hidden', () => {
  const kuva = row({ kind: 'resource', name: 'Kuva', group: 'Currency' })
  const se = row({ kind: 'resource', name: 'Steel Essence', group: 'Resource' })
  assert.deepEqual(newItemGroup(kuva), { group: 'resource', sub: 'Currency' })
  assert.deepEqual(newItemGroup(se), { group: 'resource', sub: 'Resource' })
  assert.equal(newItemHidden(['resource:Currency'], kuva), true)
  assert.equal(newItemHidden(['resource:Currency'], se), false)
  assert.equal(newItemHidden(['resource:*'], se), true)
})

test('rivens are classified, hidden, and seeded once', () => {
  const v = row({ kind: 'riven', group: 'Veiled' })
  assert.deepEqual(newItemGroup(v), { group: 'riven', sub: 'Veiled' })
  assert.equal(newItemHidden(['riven:Unveiled'], v), false)
  assert.equal(newItemHidden(['riven:*'], v), true)
  const M = RIVEN_MARK
  const cur1 = { a: 1, [M]: 1, 'riven:veiled:Rifle': 2, 'riven:x1': 1 }
  const b1 = seedRivens({ a: 1 }, cur1)
  assert.deepEqual(newCopies(b1, cur1), {}) // existing rivens are not new
  const cur2 = { ...cur1, 'riven:veiled:Rifle': 3, 'riven:x2': 1 }
  assert.deepEqual(newCopies(seedRivens(b1, cur2), cur2), {
    'riven:veiled:Rifle': 1,
    'riven:x2': 1
  })
})

test('newItemHidden hides a sub-type or a whole group', () => {
  assert.equal(newItemHidden(['mod:Common'], row({ rarity: 'Common' })), true)
  assert.equal(newItemHidden(['mod:Common'], row({ rarity: 'Rare' })), false)
  assert.equal(newItemHidden(['mod:*'], row({ rarity: 'Rare' })), true)
  assert.equal(newItemHidden(['mod:*'], row({ kind: 'arcane', rarity: 'Rare' })), false)
  assert.equal(newItemHidden([], row({ rarity: 'Rare' })), false)
})

test('resources added later start at what is owned, and a gain from 0 still shows', () => {
  const K = '/Lotus/Types/Items/MiscItems/Kuva'
  const seeded = seedBaseline({ a: 1 }, { a: 1, [K]: 5000 }, [K])
  assert.deepEqual(newCopies(seeded, { a: 1, [K]: 5000 }), {}) // no flood after an update
  assert.equal(seedBaseline(seeded, { a: 1, [K]: 9000 }, [K])[K], 5000) // seeded once only
  const spent = lowerBaseline(seeded, { a: 1, [K]: 0 })
  assert.equal(spent[K], 0) // kept at 0, not dropped
  assert.deepEqual(newCopies(seedBaseline(spent, { a: 1, [K]: 300 }, [K]), { a: 1, [K]: 300 }), {
    [K]: 300
  })
})

test('archon shards: classified by colour or Tauforged, seeded once, 0 -> 1 is new', () => {
  const s = (sub: string): { kind: string; name: string; isPrime: boolean; group: string } => ({
    kind: 'shard',
    name: 'x',
    isPrime: false,
    group: sub
  })
  assert.equal(shardSub('Azure', false), 'Azure')
  assert.equal(shardSub('Azure', true), 'Tauforged')
  assert.deepEqual(newItemGroup(s('Tauforged')), { group: 'shard', sub: 'Tauforged' })
  assert.equal(newItemHidden(['shard:Tauforged'], s('Tauforged')), true)
  assert.equal(newItemHidden(['shard:Tauforged'], s('Azure')), false)
  assert.equal(newItemHidden(['shard:*'], s('Azure')), true)
  const A = '/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystalAzure'
  const T = `${A}Mythic`
  const cur = { a: 1, [A]: 4, [T]: 0 }
  const b = seedBaseline({ a: 1 }, cur, [A, T])
  assert.deepEqual(newCopies(b, cur), {}) // owned at the update is not new
  assert.equal(seedBaseline(b, { ...cur, [A]: 9 }, [A, T])[A], 4) // seeded once only
  const gain = { ...cur, [T]: 1 }
  assert.deepEqual(newCopies(lowerBaseline(b, cur), gain), { [T]: 1 })
})

test('resource classification by type, missing type is Other', () => {
  assert.equal(resourceSub('Gem'), 'Gem')
  assert.equal(resourceSub(undefined), 'Other')
  assert.equal(resourceSub('Captura'), 'Other')
  const r = { kind: 'resource', name: 'Kuva', isPrime: false }
  assert.equal(newItemHidden(['resource:Currency'], { ...r, group: 'Currency' }), true)
  assert.equal(newItemHidden(['resource:Currency'], { ...r, group: 'Gem' }), false)
  assert.equal(newItemHidden(['resource:*'], r), true)
})

test('resource track-only filter', () => {
  assert.equal(resourceTracked([], 'a'), true)
  assert.equal(resourceTracked(['b'], 'a'), false)
  assert.equal(resourceTracked(['a', 'b'], 'a'), true)
})

test('resource gain text: top 3 by amount, then "N more"', () => {
  const l = (n: number): { name: string; extra: number }[] =>
    Array.from({ length: n }, (_, i) => ({ name: `R${i}`, extra: (i + 1) * 10 }))
  assert.equal(resourceGainText([]), '')
  assert.equal(resourceGainText(l(2)), '+20 R1 · +10 R0')
  assert.equal(resourceGainText(l(3)), '+30 R2 · +20 R1 · +10 R0')
  assert.equal(resourceGainText(l(5)), '+50 R4 · +40 R3 · +30 R2 · +2 more')
  assert.equal(resourceGainText([{ name: 'Kuva', extra: 4000 }]), '+4,000 Kuva')
})

test('ownedCounts normalises store paths', () => {
  const m = ownedCounts([{ ItemType: '/Lotus/StoreItems/Types/X', ItemCount: 3 }, {}])
  assert.equal(m.get('/Lotus/Types/X'), 3)
  assert.equal(ownedCounts(undefined).size, 0)
})
