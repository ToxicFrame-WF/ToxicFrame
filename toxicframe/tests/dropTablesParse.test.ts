import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseDropTables } from '../src/backend/dropTablesParse.ts'

const t = parseDropTables(readFileSync('tests/fixtures/droptables/sample.html', 'utf8'))

test('mission rewards carry rotation, rarity and percent chance', () => {
  assert.deepEqual(t.items['steel fiber'], [
    { location: 'Mercury/Apollodorus (Survival), Rotation B', chance: 7.69, rarity: 'Rare' }
  ])
  assert.deepEqual(t.items['100 endo'][0], {
    location: 'Mercury/Apollodorus (Survival), Rotation A',
    chance: 50,
    rarity: 'Common'
  })
})

test('sortie header becomes "Sorties" and bounties get their hub and amount', () => {
  assert.equal(t.items['ayatan anasa sculpture'][0].location, 'Sorties')
  const ox = t.items['oxium'][0]
  assert.equal(ox.location, 'Earth/Cetus (Level 5 - 15 Cetus Bounty), Rotation A')
  assert.equal(ox.amount, 100)
  assert.ok(t.items['100x oxium'], 'full name kept as a key too')
})

test('enemy sources multiply source chance and item chance', () => {
  assert.deepEqual(t.items['arcane truculence'][0], {
    location: 'Scaldra Screamer',
    chance: 12.5,
    rarity: 'Uncommon'
  })
  assert.equal(t.items['techrot motherboard'][0].chance, 100)
})

test('relics: contents per refinement, and where the rewards drop', () => {
  const intact = t.relics['axi a1 relic'].Intact
  assert.deepEqual(intact[0], { name: 'Akstiletto Prime Barrel', chance: 11, rarity: 'Uncommon' })
  assert.equal(intact.length, 6)
  const locs = t.items['akstiletto prime barrel'].map((d) => d.location)
  assert.deepEqual(locs, ['Axi A1 Relic', 'Axi A1 Relic (Exceptional)'])
})

test('empty or foreign html gives an empty index', () => {
  assert.deepEqual(parseDropTables('<p>nothing</p>'), { items: {}, relics: {} })
})
