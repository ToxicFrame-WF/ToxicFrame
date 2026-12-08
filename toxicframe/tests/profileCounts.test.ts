import test from 'node:test'
import assert from 'node:assert/strict'
import { craftCounts } from '../src/renderer/src/profileCounts.ts'

test('counts built items and blueprints, StoreItems prefix ignored', () => {
  const c = craftCounts({
    MiscItems: [
      { ItemType: '/Lotus/Types/Items/MiscItems/Forma', ItemCount: 5 },
      { ItemType: '/Lotus/StoreItems/Types/Items/MiscItems/UtilityUnlocker', ItemCount: 2 }
    ],
    Recipes: [{ ItemType: '/Lotus/Types/Recipes/Components/FormaBlueprint', ItemCount: 3 }]
  })
  assert.deepEqual(c.forma, { built: 5, blueprints: 3 })
  assert.equal(c.exilusFrame.built, 2)
  assert.equal(c.reactor.built, 0)
})

test('missing inventory gives zeros', () => {
  assert.equal(craftCounts(undefined).catalyst.blueprints, 0)
  assert.equal(craftCounts({ MiscItems: 'x' }).forma.built, 0)
})
