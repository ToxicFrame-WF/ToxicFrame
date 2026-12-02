import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildDeExport,
  dePicture,
  mergeDeCatalog,
  fillMissing
} from '../src/backend/deExportParse.ts'
import { addDeRelics, buildRelicBase } from '../src/backend/relicsCore.ts'
import { buildCatalog } from '../src/backend/catalogCore.ts'

const relicEntry = (id: string, name: string): object => ({
  uniqueName: id,
  name,
  relicRewards: [
    {
      rewardName: '/Lotus/StoreItems/Types/Recipes/WarframeRecipes/CitrineHelmetBlueprint',
      rarity: 'RARE',
      itemCount: 1
    }
  ]
})
const files = {
  upgrades: undefined,
  manifest: JSON.stringify({
    Manifest: [
      {
        uniqueName: '/Lotus/StoreItems/Types/Recipes/Weapons/WeaponParts/SteflosPrimeStock',
        textureLocation: '/Lotus/Interface/Icons/GenericGunPrimeStock.png!00_abc'
      },
      { uniqueName: '/Lotus/NoPicture' }
    ]
  }),
  arcanes: JSON.stringify({
    ExportRelicArcane: [
      relicEntry('/Lotus/P/AxiC12Bronze', 'Axi C12 Relic'),
      relicEntry('/Lotus/P/AxiC12Silver', 'Axi C12 Relic'),
      relicEntry('/Lotus/P/LithA1Bronze', 'Lith A1 Relic')
    ]
  }),
  warframes: JSON.stringify({
    ExportWarframes: [
      {
        uniqueName: '/Lotus/Powersuits/Geode/CitrinePrime',
        name: 'Citrine Prime',
        health: 400,
        masteryReq: 0,
        abilities: [{ abilityUniqueName: '/A', abilityName: 'Blast', description: 'Boom' }]
      },
      { uniqueName: '/Lotus/Powersuits/Old', name: 'Old' }
    ],
    ExportAbilities: [{ uniqueName: '/Lotus/Ab', name: 'x' }]
  }),
  weapons: JSON.stringify({
    ExportWeapons: [],
    ExportRailjackWeapons: [{ uniqueName: '/Lotus/RJ', name: 'RJ' }]
  }),
  resources: JSON.stringify({
    ExportResources: [
      {
        uniqueName: '/Lotus/Types/Recipes/WarframeRecipes/CitrineHelmetComponent',
        name: 'Citrine Prime Neuroptics',
        primeSellingPrice: 100
      }
    ]
  }),
  recipes: JSON.stringify({
    ExportRecipes: [
      {
        uniqueName: '/Lotus/StoreItems/Types/Recipes/WarframeRecipes/CitrineHelmetBlueprint',
        resultType: '/Lotus/Types/Recipes/WarframeRecipes/CitrineHelmetComponent',
        tradable: true
      },
      { uniqueName: '/Lotus/Types/Recipes/Other', resultType: '/Lotus/Unknown' }
    ]
  })
}

test('buildDeExport keeps Intact relics, the named lists and only known recipes', () => {
  const de = buildDeExport(files, 1)
  assert.deepEqual(
    de.relics.map((r) => [r.id, r.tier, r.name]),
    [
      ['/Lotus/P/AxiC12Bronze', 'Axi', 'C12'],
      ['/Lotus/P/LithA1Bronze', 'Lith', 'A1']
    ]
  )
  assert.equal(de.relics[0].rewards[0].rarity, 'rare')
  assert.deepEqual(Object.keys(de.weapons), []) // Railjack list ignored
  assert.deepEqual(Object.keys(de.recipes), [
    '/Lotus/Types/Recipes/WarframeRecipes/CitrineHelmetBlueprint'
  ])
})

test('DE relics fill only the ones browse.wf lacks, with part names from the merged recipes', () => {
  const de = buildDeExport(files, 1)
  const base = buildRelicBase(
    {
      '/Lotus/P/LithA1Bronze': {
        era: 'Lith',
        category: 'A1',
        quality: 'VPQ_BRONZE',
        rewardManifest: 'm'
      }
    },
    { m: [] }
  )
  const recipes = fillMissing({}, de.recipes)
  const out = addDeRelics(base, de.relics, recipes)
  assert.deepEqual(
    out.map((r) => `${r.tier} ${r.name}`),
    ['Axi C12', 'Lith A1']
  )
  assert.equal(out[1].rewards.length, 0) // browse.wf's entry kept
  const w = out[0].rewards[0]
  assert.equal(w.rarity, 'Rare')
  assert.equal(w.result, '/Lotus/Types/Recipes/WarframeRecipes/CitrineHelmetComponent')
})

test('mergeDeCatalog adds missing frames and parts to the catalog, keeps browse.wf entries', () => {
  const de = buildDeExport(files, 1)
  const exports = { ExportWarframes: { '/Lotus/Powersuits/Old': { name: 'k:old', masteryReq: 0 } } }
  const m = mergeDeCatalog(exports, { 'k:old': 'Browse Old' }, de)
  const cat = buildCatalog(m.exports, m.dict).items
  assert.equal(cat['/Lotus/Powersuits/Old'].name, 'Browse Old')
  const f = cat['/Lotus/Powersuits/Geode/CitrinePrime']
  assert.equal(f.name, 'Citrine Prime')
  assert.equal(f.masterable, true)
  assert.equal(f.category, 'Warframes')
  assert.equal(f.isPrime, true)
  assert.equal(f.abilities?.[0].name, 'Blast')
  assert.equal(
    cat['/Lotus/Types/Recipes/WarframeRecipes/CitrineHelmetComponent'].name,
    'Citrine Prime Neuroptics'
  )
})

test('buildDeExport keeps picture paths by unique name; dePicture points at DE', () => {
  const de = buildDeExport(files, 1)
  assert.deepEqual(de.pictures, {
    '/Lotus/Types/Recipes/Weapons/WeaponParts/SteflosPrimeStock':
      '/Lotus/Interface/Icons/GenericGunPrimeStock.png!00_abc'
  })
  assert.equal(
    dePicture(de.pictures['/Lotus/Types/Recipes/Weapons/WeaponParts/SteflosPrimeStock']),
    'https://content.warframe.com/PublicExport/Lotus/Interface/Icons/GenericGunPrimeStock.png!00_abc'
  )
})
