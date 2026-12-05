import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildCatalog } from '../src/backend/catalogCore.ts'

const dict = {
  '/L/FrameName': 'Mag Prime',
  '/L/Chassis': 'Mag Prime Chassis',
  '/L/Neuro': 'Mag Prime Neuroptics',
  '/L/Cell': 'Orokin Cell',
  '/L/BratonName': 'Braton Prime',
  '/L/Barrel': 'Braton Prime Barrel',
  '/L/Ser': 'Serration',
  '/L/Arc': 'Arcane Energize',
  '/L/ArcLine': '|val| Energy',
  '/L/Ferrite': 'Ferrite'
}
const exports = {
  ExportWarframes: {
    '/Lotus/StoreItems/Powersuits/Mag/MagPrime': {
      name: '/L/FrameName',
      productCategory: 'Suits',
      masteryReq: 0,
      health: 100
    }
  },
  ExportWeapons: {
    '/Lotus/Weapons/BratonPrime': {
      name: '/L/BratonName',
      productCategory: 'LongGuns',
      slot: 1,
      masteryReq: 8,
      criticalChance: 0.12
    }
  },
  ExportUpgrades: {
    '/Lotus/Mods/Serration': {
      name: '/L/Ser',
      polarity: 'AP_ATTACK',
      rarity: 'UNCOMMON',
      baseDrain: 4,
      fusionLimit: 10,
      type: 'PRIMARY',
      compatName: 'Rifle',
      tradable: true
    }
  },
  ExportArcanes: {
    '/Lotus/Arc': {
      name: '/L/Arc',
      rarity: 'LEGENDARY',
      levelStats: [[{ tag: '/L/ArcLine', sub: { val: '+10' } }]]
    }
  },
  ExportResources: {
    '/Lotus/Types/Items/MiscItems/Ferrite': { name: '/L/Ferrite', productCategory: 'MiscItems' },
    '/Lotus/Types/Items/MiscItems/OrokinCell': { name: '/L/Cell', productCategory: 'MiscItems' },
    '/Lotus/Types/Recipes/MagPrimeChassisComponent': {
      name: '/L/Chassis',
      productCategory: 'MiscItems',
      primeSellingPrice: 45
    },
    '/Lotus/Types/Recipes/MagPrimeNeuro': {
      name: '/L/Neuro',
      productCategory: 'MiscItems',
      primeSellingPrice: 15
    },
    '/Lotus/Types/Recipes/BratonPrimeBarrel': {
      name: '/L/Barrel',
      productCategory: 'MiscItems',
      primeSellingPrice: 15
    }
  },
  ExportRecipes: {
    '/Lotus/Types/Recipes/MagPrimeBlueprint': {
      resultType: '/Lotus/Powersuits/Mag/MagPrime',
      buildPrice: 25000,
      buildTime: 100,
      primeSellingPrice: 100,
      tradable: true,
      ingredients: [
        { ItemType: '/Lotus/Types/Recipes/MagPrimeChassisComponent', ItemCount: 1 },
        { ItemType: '/Lotus/Types/Recipes/MagPrimeNeuro', ItemCount: 1 },
        { ItemType: '/Lotus/Types/Items/MiscItems/OrokinCell', ItemCount: 3 }
      ]
    },
    '/Lotus/Types/Recipes/BratonPrimeBlueprint': {
      resultType: '/Lotus/Weapons/BratonPrime',
      tradable: true,
      ingredients: [{ ItemType: '/Lotus/Types/Recipes/BratonPrimeBarrel', ItemCount: 1 }]
    }
  }
}

const { items } = buildCatalog(exports, dict)

test('names come from the dictionary and StoreItems paths are normalised', () => {
  assert.equal(items['/Lotus/Powersuits/Mag/MagPrime'].name, 'Mag Prime')
  assert.equal(items['/Lotus/Types/Items/MiscItems/Ferrite'].name, 'Ferrite')
})

test('a prime warframe has a blueprint and parts with counts, tradable and ducats', () => {
  const f = items['/Lotus/Powersuits/Mag/MagPrime']
  assert.equal(f.category, 'Warframes')
  assert.equal(f.isPrime, true)
  assert.equal(f.masterable, true)
  assert.equal(f.masteryReq, 0)
  assert.equal(f.buildPrice, 25000)
  assert.deepEqual(
    f.components!.map((c) => [c.name, c.itemCount, c.tradable, c.ducats]),
    [
      ['Blueprint', 1, true, 100],
      ['Chassis', 1, true, 45],
      ['Neuroptics', 1, true, 15],
      ['Orokin Cell', 3, false, undefined]
    ]
  )
})

test('a weapon has a category from its product category and parts', () => {
  const w = items['/Lotus/Weapons/BratonPrime']
  assert.equal(w.category, 'Primary')
  assert.equal(w.criticalChance, 0.12)
  assert.equal(w.components!.find((c) => c.name === 'Barrel')!.ducats, 15)
})

test('a mod uses the @wfcd spelling for polarity, rarity and type', () => {
  const m = items['/Lotus/Mods/Serration']
  assert.deepEqual(
    [m.category, m.polarity, m.rarity, m.type, m.baseDrain, m.tradable, m.masterable],
    ['Mods', 'madurai', 'Uncommon', 'Primary Mod', 4, true, undefined]
  )
})

test('an arcane has readable rank lines and is tradable', () => {
  const a = items['/Lotus/Arc']
  assert.equal(a.category, 'Arcanes')
  assert.equal(a.rarity, 'Legendary')
  assert.deepEqual(a.levelStats, [['+10 Energy']])
  assert.equal(a.tradable, true)
})

test('a resource is a plain item and missing export files are fine', () => {
  assert.equal(items['/Lotus/Types/Items/MiscItems/Ferrite'].category, 'Resources')
  assert.deepEqual(buildCatalog({}, {}).items, {})
})

test('railjack avionics and focus upgrades are mods; weapons keep maxLevelCap; Primed is prime', () => {
  const d = {
    '/L/Av': 'Battle Stations',
    '/L/Fo': 'Affinity Spike',
    '/L/Kuva': 'Kuva Bramma',
    '/L/P': 'Primed Heated Charge'
  }
  const c = buildCatalog(
    {
      ExportAvionics: {
        '/Lotus/Av': { name: '/L/Av', rarity: 'RARE', polarity: 'AP_TACTIC', fusionLimit: 5 }
      },
      ExportFocusUpgrades: { '/Lotus/Fo': { name: '/L/Fo', rarity: 'UNCOMMON', fusionLimit: 3 } },
      ExportWeapons: {
        '/Lotus/Kuva': { name: '/L/Kuva', slot: 1, productCategory: 'LongGuns', maxLevelCap: 40 }
      },
      ExportUpgrades: { '/Lotus/P': { name: '/L/P', type: 'PRIMARY' } }
    },
    d
  ).items
  assert.equal(c['/Lotus/Av'].category, 'Mods')
  assert.equal(c['/Lotus/Av'].type, 'Railjack Mod')
  assert.equal(c['/Lotus/Fo'].type, 'Focus Way')
  assert.equal(c['/Lotus/Kuva'].maxLevelCap, 40)
  assert.equal(c['/Lotus/P'].isPrime, true)
})

test('two blueprints for one item: the one built from crafted parts wins', () => {
  const part = (n: string): object => ({ name: n })
  const c = buildCatalog(
    {
      ExportWeapons: { '/Lotus/Brakk': { name: '/L/B', slot: 0, productCategory: 'Pistols' } },
      ExportResources: {
        '/Lotus/Types/Recipes/WeaponParts/Barrel': part('/L/Bar'),
        '/Lotus/Neurode': part('/L/N')
      },
      ExportRecipes: {
        '/Lotus/Parts': {
          resultType: '/Lotus/Brakk',
          ingredients: [{ ItemType: '/Lotus/Types/Recipes/WeaponParts/Barrel' }]
        },
        '/Lotus/Types/Recipes/WeaponParts/Barrel': {
          resultType: '/Lotus/Types/Recipes/WeaponParts/Barrel',
          ingredients: []
        },
        '/Lotus/Bulk': { resultType: '/Lotus/Brakk', ingredients: [{ ItemType: '/Lotus/Neurode' }] }
      }
    },
    { '/L/B': 'Brakk', '/L/Bar': 'Brakk Barrel', '/L/N': 'Neurode' }
  ).items
  assert.deepEqual(
    c['/Lotus/Brakk'].components?.map((x) => x.name),
    ['Blueprint', 'Barrel']
  )
})

test('a tagged archwing weapon names its parts without the item name', () => {
  const c = buildCatalog(
    {
      ExportWeapons: { '/Lotus/Kaszas': { name: '/L/K', slot: 5, productCategory: 'SpaceMelee' } },
      ExportResources: { '/Lotus/Types/Recipes/Blade': { name: '/L/Bl' } },
      ExportRecipes: {
        '/Lotus/BP': {
          resultType: '/Lotus/Kaszas',
          ingredients: [{ ItemType: '/Lotus/Types/Recipes/Blade' }]
        }
      }
    },
    { '/L/K': '<ARCHWING> Kaszas', '/L/Bl': 'Kaszas Blade' }
  ).items
  assert.deepEqual(
    c['/Lotus/Kaszas'].components?.map((x) => x.name),
    ['Blueprint', 'Blade']
  )
})
