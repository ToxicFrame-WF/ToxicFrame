import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildSets } from '../src/renderer/src/hooks/buildSets.ts'

test('buildSets counts buildable sets from the scarcest part', () => {
  const m = (name: string, need?: number): InvMeta => ({
    kind: 'part',
    name,
    parent: 'p',
    tradable: true,
    isPrime: true,
    need
  })
  const meta = { a: m('Foo Prime Barrel'), b: m('Foo Prime Stock', 2) }
  const [s] = buildSets(
    meta,
    [
      { key: 'a', count: 5 },
      { key: 'b', count: 5 }
    ],
    new Map()
  )
  assert.equal(s.slug, 'foo_prime_set')
  assert.equal(s.count, 2)
})

test('a frame part and its unbuilt blueprint are one part, owned counts add up', () => {
  const m = (name: string, parent = 'f'): InvMeta => ({
    kind: 'part',
    name,
    parent,
    tradable: true,
    isPrime: true
  })
  const R = '/Recipes/Ash'
  const meta = {
    [`${R}PrimeBlueprint`]: m('Ash Prime Blueprint'),
    [`${R}PrimeChassisComponent`]: m('Ash Prime Chassis'),
    [`${R}PrimeChassisBlueprint`]: m('Ash Prime Chassis Blueprint')
  }
  const [s] = buildSets(
    meta,
    [
      { key: `${R}PrimeBlueprint`, count: 1 },
      { key: `${R}PrimeChassisComponent`, count: 1 },
      { key: `${R}PrimeChassisBlueprint`, count: 2 }
    ],
    new Map()
  )
  assert.equal(s.setParts!.length, 2)
  assert.equal(s.setParts!.find((p) => p.name === 'Chassis')!.have, 3)
  assert.equal(s.count, 1)
})
