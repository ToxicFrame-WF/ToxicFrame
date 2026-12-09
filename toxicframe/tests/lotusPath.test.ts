import { test } from 'node:test'
import assert from 'node:assert/strict'
import { plainLotusPath } from '../src/backend/lotusPath.ts'
import { isRolledRiven } from '../src/renderer/src/rivens.ts'

test('plainLotusPath only maps a leading /Lotus/StoreItems/', () => {
  assert.equal(plainLotusPath('/Lotus/StoreItems/Types/X'), '/Lotus/Types/X')
  assert.equal(plainLotusPath('/Lotus/Types/X'), '/Lotus/Types/X')
  assert.equal(plainLotusPath('/Foo/Lotus/StoreItems/X'), '/Foo/Lotus/StoreItems/X')
  assert.equal(plainLotusPath(''), '')
})

test('isRolledRiven counts rare rivens only (My contracts rule)', () => {
  assert.ok(isRolledRiven('/Lotus/Upgrades/Mods/Randomized/LotusRifleRandomModRare'))
  assert.ok(!isRolledRiven('/Lotus/Upgrades/Mods/Randomized/RawRifleRandomMod'))
  assert.ok(!isRolledRiven('/Lotus/Upgrades/Mods/Randomized/Other'))
})
