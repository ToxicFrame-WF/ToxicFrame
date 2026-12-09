import { mock, test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'module'

// src/backend imports siblings without '.ts', which plain node cannot resolve
registerHooks({
  resolve: (spec, ctx, next) => {
    try {
      return next(spec, ctx)
    } catch (e) {
      if (spec.startsWith('.')) return next(spec + '.ts', ctx)
      throw e
    }
  }
})

const { setPlatform } = await import('../src/backend/platform/platform.ts')
setPlatform({
  dataPath: (...p: string[]) => p.join('/'),
  // only the saved picture map exists; every other file is missing
  readText: async (path: string) =>
    path.endsWith('browse-icons-2.json')
      ? JSON.stringify({ data: { '/Lotus/A': '/a.png' } })
      : null,
  writeTextAtomic: async () => {},
  emit: () => {}
} as unknown as never)
globalThis.fetch = (() => Promise.reject(new Error('offline'))) as typeof fetch

const { allBrowseIcons } = await import('../src/backend/browseIcons.ts')
// a catalog with one craftable item, so the crafting list gets cached
mock.module(new URL('../src/backend/browseCatalog.ts', import.meta.url).href, {
  namedExports: {
    onCatalogUpdated: () => {},
    peekCatalog: () => ({
      items: {
        '/Lotus/Weapons/Tenno/Rifle/Foo': {
          uniqueName: '/Lotus/Weapons/Tenno/Rifle/Foo',
          name: 'Foo',
          masterable: true,
          components: [
            { uniqueName: '/Lotus/Types/Items/MiscItems/Ferrite', name: 'Ferrite', itemCount: 1 }
          ]
        }
      }
    })
  }
})
const { getCraftables } = await import('../src/backend/craftingData.ts')

test('the picture map arriving rebuilds a cache built while it was empty', async () => {
  const list = getCraftables()
  assert.equal(list.length, 1)
  assert.equal(getCraftables(), list) // cached
  assert.deepEqual(allBrowseIcons(), {}) // starts the saved-map load
  await new Promise((r) => setTimeout(r, 50))
  assert.notEqual(getCraftables(), list)
})
