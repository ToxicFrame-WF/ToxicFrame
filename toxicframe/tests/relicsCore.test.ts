import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildRelicBase, buildShopBase, chancesFor, rewardName } from '../src/backend/relicsCore.ts'

const relics = {
  '/Lotus/Types/Game/Projections/T1VoidProjectionLithABronze': {
    era: 'Lith',
    category: 'A1',
    quality: 'VPQ_BRONZE',
    rewardManifest: '/M/A',
    icon: '/i.png',
    vaultedAt: 5
  },
  '/Lotus/Types/Game/Projections/T1VoidProjectionLithASilver': {
    era: 'Lith',
    category: 'A1',
    quality: 'VPQ_SILVER',
    rewardManifest: '/M/A'
  },
  '/Lotus/Types/Game/Projections/T5VoidProjectionImmortalOmniA': {
    era: 'Requiem',
    category: 'Eterna',
    quality: 'VPQ_BRONZE',
    rewardManifest: '/M/Missing',
    vaultedAt: 1
  }
}
const rewards = {
  '/M/A': [
    [
      {
        type: '/Lotus/StoreItems/Types/Recipes/Components/FormaBlueprint',
        itemCount: 2,
        rarity: 'COMMON'
      },
      {
        type: '/Lotus/StoreItems/Types/Recipes/Weapons/NikanaPrimeBlueprint',
        itemCount: 1,
        rarity: 'RARE'
      }
    ]
  ]
}
const recipes = {
  '/Lotus/Types/Recipes/Weapons/NikanaPrimeBlueprint': {
    resultType: '/Lotus/Weapons/Nikana',
    tradable: true
  }
}

test('one relic per era+name, id is the Intact entry, Requiem never vaulted', () => {
  const list = buildRelicBase(relics, rewards, recipes, (p) =>
    p === '/Lotus/Weapons/Nikana' ? 'Nikana Prime' : undefined
  )
  assert.equal(list.length, 2)
  const lith = list.find((r) => r.tier === 'Lith')!
  assert.equal(lith.id, '/Lotus/Types/Game/Projections/T1VoidProjectionLithABronze')
  assert.equal(lith.vaulted, true)
  assert.deepEqual(
    lith.rewards.map((r) => [r.path, r.count, r.rarity]),
    [
      ['/Lotus/Types/Recipes/Components/FormaBlueprint', 2, 'Common'],
      ['/Lotus/Types/Recipes/Weapons/NikanaPrimeBlueprint', 1, 'Rare']
    ]
  )
  assert.equal(lith.rewards[1].resultName, 'Nikana Prime')
  const req = list.find((r) => r.tier === 'Requiem')!
  assert.equal(req.vaulted, false)
  assert.deepEqual(req.rewards, []) // missing manifest: no rewards, no crash
})

test('reward names and chances', () => {
  assert.equal(rewardName('Forma Blueprint', 2), '2X Forma Blueprint')
  assert.equal(rewardName('<ARCHWING> Odonata Prime Blueprint', 1), 'Odonata Prime Blueprint')
  // exact table numbers win; no table (or a missing name) falls back to DE's odds
  assert.equal(
    chancesFor('A', 'Rare', {
      Intact: [{ name: 'A', chance: 2 }],
      Radiant: [{ name: 'A', chance: 10.5 }]
    }).Radiant,
    10.5
  )
  assert.deepEqual(chancesFor('A', 'Uncommon'), {
    Intact: 11,
    Exceptional: 13,
    Flawless: 17,
    Radiant: 20
  })
  // Requiem lists one table: every state uses it
  assert.equal(chancesFor('A', 'Rare', { Intact: [{ name: 'A', chance: 9.5 }] }).Flawless, 9.5)
})

test('shop base keys by the name the screen uses and keeps cost and rank', () => {
  const shop = buildShopBase({
    CetusSyndicate: {
      favours: [
        { storeItem: '/Lotus/StoreItems/Weapons/X', standingCost: 1000, requiredLevel: 2 },
        { storeItem: '/Lotus/StoreItems/Y', standingCost: 0 },
        { nope: 1 }
      ]
    }
  })
  assert.deepEqual(shop.Ostron, [
    { path: '/Lotus/Weapons/X', cost: 1000, rank: 2 },
    { path: '/Lotus/Y', cost: undefined, rank: undefined }
  ])
  assert.deepEqual(shop['New Loka'], []) // absent syndicate: empty, not missing
})
