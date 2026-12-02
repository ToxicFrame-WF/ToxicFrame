/* eslint-disable @typescript-eslint/no-explicit-any */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildLookup } from '../src/renderer/src/itemLookup.ts'
import {
  buildInventoryMeta,
  buildItemDetail,
  buildModDetail
} from '../src/backend/inventoryMetaCore.ts'

const item = (uniqueName: string, name: string, category: string, extra = {}): any => ({
  uniqueName,
  name,
  category,
  ...extra
})
const src: any = {
  catalog: {
    items: {
      '/m/Mod': item('/m/Mod', 'Fast Mod', 'Mods', { fusionLimit: 5, baseDrain: 4 }),
      '/a/Arc': item('/a/Arc', 'Arcane X', 'Arcanes', { levelStats: [['a'], ['b <X>c'], ['d']] }),
      '/w/Gun': item('/w/Gun', 'Gun', 'Primary', {
        trigger: 'AUTO',
        damage: { impact: 5 },
        components: [
          {
            uniqueName: '/Lotus/Types/Recipes/GunBP',
            name: 'Blueprint',
            itemCount: 1,
            tradable: false
          },
          { uniqueName: '/r/Neurodes', name: 'Neurodes', itemCount: 2, tradable: false }
        ]
      })
    }
  },
  wiki: { mods: { '/m/Mod': { image: 'i.png', link: 'L' } }, frames: {}, weapons: {} },
  drops: (n: string) => (n === 'Gun Blueprint' ? [{ location: 'Boss', chance: 5 }] : []),
  modStats: null,
  lookup: null,
  image: () => undefined
}

test('meta: mods and arcanes, unlisted mods are not tradable', () => {
  const m = buildInventoryMeta(src)
  assert.equal(m['/m/Mod'].image, 'i.png')
  assert.equal(m['/m/Mod'].tradable, false)
  assert.equal(m['/a/Arc'].maxRank, 2)
})

test('mod and arcane detail', () => {
  assert.equal(buildModDetail(src, '/m/Mod')?.drainMax, 9)
  assert.deepEqual(buildModDetail(src, '/a/Arc')?.levelStats[1], ['b c'])
  assert.equal(buildModDetail(src, '/nope'), null)
})

test('weapon detail: one mode, blueprint drops by item name', () => {
  const d = buildItemDetail(src, '/w/Gun')
  assert.equal(d?.weapon?.trigger, 'Auto')
  assert.deepEqual(d?.weapon?.modes[0].damage, { impact: 5 })
  assert.equal(d?.components.find((c) => c.name === 'Blueprint')?.drops.length, 1)
})

test('mod detail: syndicate shop from the export, not repeated by the wiki list', () => {
  const s = {
    ...src,
    shops: () => ({ 'Steel Meridian': [{ name: 'Fast Mod', cost: 25000, rank: 3 }] })
  }
  const shop = buildModDetail(s, '/m/Mod')?.drops.filter((d) => d.location.endsWith('shop'))
  assert.deepEqual(shop, [
    { location: 'Steel Meridian shop', chance: 0, note: 'rank 3, 25,000 standing' }
  ])
})

test('a part the export calls untradable but warframe.market lists is a tradable part', () => {
  const s: any = {
    ...src,
    catalog: {
      items: {
        '/p/Epi': item('/p/Epi', 'Epitaph', 'Secondary', {
          components: [
            {
              uniqueName: '/Lotus/Types/Recipes/WeaponParts/EpiBarrel',
              name: 'Barrel',
              itemCount: 1,
              tradable: false
            }
          ]
        })
      }
    },
    lookup: buildLookup({}) && {
      ...buildLookup({}),
      refToSlug: { '/Lotus/Types/Recipes/WeaponParts/EpiBarrel': 'epitaph_barrel' }
    }
  }
  const m = buildInventoryMeta(s)['/Lotus/Types/Recipes/WeaponParts/EpiBarrel']
  assert.equal(m?.kind, 'part')
  assert.equal(m?.tradable, true)
})
