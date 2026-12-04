import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeWikiMods } from '../src/backend/deExportParse.ts'
import { buildCatalog } from '../src/backend/catalogCore.ts'

const COLD = '/Lotus/Powersuits/Frost/IceShieldAugment2Card'
const AMALGAM = '/Lotus/Upgrades/Mods/DualSource/Rifle/SerratedRushMod'
const STARTER = '/Lotus/Upgrades/Mods/Rifle/BeginnerSerratedRushMod'
const wiki = {
  [COLD]: {
    name: 'Cold Front',
    tradable: true,
    rarity: 'Rare',
    polarity: 'zenurik',
    baseDrain: 6,
    maxRank: 3,
    type: 'Frost',
    augment: true
  },
  [AMALGAM]: { name: 'Amalgam Serrated Rush', tradable: true, baseDrain: 6, maxRank: 5 }
}
const exports = {
  ExportUpgrades: {
    [AMALGAM]: {
      name: 'n:a',
      type: 'PRIMARY',
      rarity: 'RARE',
      polarity: 'AP_ATTACK',
      tradable: false
    },
    [STARTER]: {
      name: 'n:s',
      type: 'PRIMARY',
      rarity: 'COMMON',
      polarity: 'AP_ATTACK',
      tradable: false
    }
  }
}
const dict = { 'n:a': 'Amalgam Serrated Rush', 'n:s': 'Serrated Rush' }

test('wiki fills a missing mod and leaves mods the export has alone', () => {
  const m = mergeWikiMods(exports, dict, wiki)
  const items = buildCatalog(m.exports, m.dict).items
  assert.deepEqual(
    [items[COLD].name, items[COLD].type, items[COLD].rarity, items[COLD].polarity],
    ['Cold Front', 'Warframe Mod', 'Rare', 'zenurik']
  )
  assert.equal(items[COLD].baseDrain, 6)
  assert.equal(items[COLD].fusionLimit, 3)
  assert.equal(items[COLD].tradable, true)
  assert.equal(items[AMALGAM].tradable, false) // DE, wiki and warframe.market: not tradable
  assert.equal(items[STARTER].tradable, false)
  assert.equal(exports.ExportUpgrades[AMALGAM].tradable, false) // input untouched
})

test('works with no wiki mods and skips entries that are not mods', () => {
  assert.equal(mergeWikiMods(exports, dict, {}).exports.ExportUpgrades[AMALGAM].tradable, false)
  const m = mergeWikiMods(exports, dict, { '/Lotus/Set': { name: 'X', type: 'Set' } })
  assert.equal(Object.keys(m.exports.ExportUpgrades).length, 2)
})
