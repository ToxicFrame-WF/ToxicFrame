import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildLookup, slugFor, slugForName } from '../src/renderer/src/itemLookup.ts'

const meta = {
  ash_prime_chassis_blueprint: {
    name: 'Ash Prime Chassis Blueprint',
    gameRef: '/Lotus/Types/Recipes/WarframeRecipes/AshPrimeChassisBlueprint'
  },
  broken_war_set: { name: 'Broken War Set' },
  war_blade: { name: 'War Blade' },
  kavats_grace: { name: "Kavat's Grace" },
  dual_decurion_set: { name: 'Dual Decurion Set' },
  decurion_barrel: { name: 'Decurion Barrel' }
}
const sets = {
  broken_war_set: [{ slug: 'war_blade' }],
  dual_decurion_set: [{ slug: 'decurion_barrel' }]
}
const l = buildLookup(meta, sets)

test('unique name and slug go both ways', () => {
  const ref = '/Lotus/Types/Recipes/WarframeRecipes/AshPrimeChassisBlueprint'
  assert.equal(l.refToSlug[ref], 'ash_prime_chassis_blueprint')
  assert.equal(l.slugToRef.ash_prime_chassis_blueprint, ref)
  assert.equal(slugFor(l, ref, 'wrong name'), 'ash_prime_chassis_blueprint')
})

test('names: exact, blueprint suffix, set-part wording, normalized', () => {
  assert.equal(slugForName(l, 'War Blade'), 'war_blade')
  assert.equal(slugForName(l, 'Ash Prime Chassis'), 'ash_prime_chassis_blueprint')
  assert.equal(slugForName(l, 'Broken War Blade'), 'war_blade')
  assert.equal(slugForName(l, 'Dual Decurion Barrel'), 'decurion_barrel')
  assert.equal(slugForName(l, 'KAVATS  grace'), 'kavats_grace')
  assert.equal(slugForName(l, 'Kavat’s Grace'), 'kavats_grace')
  assert.equal(slugForName(l, 'Nothing Here'), undefined)
})

test('names as the app builds them: "<item> <part>" with the part already naming the item', () => {
  // inventoryMeta joins parent and component names; @wfcd's part is "War Blade" / "Decurion Barrel"
  assert.equal(slugForName(l, 'Broken War War Blade'), 'war_blade')
  assert.equal(slugForName(l, 'Dual Decurion Decurion Barrel'), 'decurion_barrel')
  // a repeated word that leads nowhere still misses
  assert.equal(slugForName(l, 'War War Nothing'), undefined)
})
