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

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const T0 = 1_800_000_000_000
const files: Record<string, string> = {}
const times: Record<string, number> = {}
let fetches: string[] = []
let fetchOk = false
let fetchBody = ''

const { setPlatform } = await import('../src/backend/platform/platform.ts')
setPlatform({
  appVersion: 'test',
  dataPath: (...p: string[]) => p.join('/'),
  readText: async (p: string) => files[p] ?? null,
  modifiedAt: async (p: string) => times[p] ?? null,
  writeTextAtomic: async (p: string, t: string) => void (files[p] = t),
  emit: () => {},
  fetch: async (url: string) => {
    fetches.push(url)
    if (!fetchOk) throw new Error('offline')
    return new Response(fetchBody)
  }
} as unknown as never)

// the shop test needs a catalog with one tradable mod and a switchable item lookup
let lookup: unknown = null
mock.module(new URL('../src/backend/browseCatalog.ts', import.meta.url).href, {
  namedExports: {
    onCatalogUpdated: () => {},
    peekCatalog: () => ({
      items: { '/Lotus/Mod': { uniqueName: '/Lotus/Mod', name: 'Foo Mod', tradable: true } }
    })
  }
})
mock.module(new URL('../src/backend/itemLookup.ts', import.meta.url).href, {
  namedExports: { peekItemLookup: () => lookup }
})

mock.timers.enable({ apis: ['Date'], now: T0 })

const { getMasteryIcons } = await import('../src/backend/masteryIcons.ts')
const { loadSchedule } = await import('../src/backend/arbitrations.ts')
const { getItemMeta, peekItemMeta, onItemMetaUpdated } = await import('../src/backend/itemMeta.ts')

// a failed download keeps the saved copy and is not tried again for an hour
async function retriesAfterAnHour(call: () => Promise<unknown>, expected: unknown): Promise<void> {
  fetches = []
  fetchOk = false
  assert.deepEqual(await call(), expected)
  assert.equal(fetches.length, 1)
  assert.deepEqual(await call(), expected)
  mock.timers.tick(HOUR - 1000)
  assert.deepEqual(await call(), expected)
  assert.equal(fetches.length, 1, 'no new attempt inside the hour')
  mock.timers.tick(2000)
  assert.deepEqual(await call(), expected)
  assert.equal(fetches.length, 2, 'retried after the hour')
}

test('masteryIcons: failed download keeps the saved copy, retries after 1 hour', async () => {
  files['mastery-icons.json'] = JSON.stringify({ at: T0 - 40 * DAY, icons: { 1: 'a.png' } })
  await retriesAfterAnHour(getMasteryIcons, { 1: 'a.png' })
})

test('arbitrations: failed download keeps the saved copy, retries after 1 hour', async () => {
  files['arbys.txt'] = '1800000000,SolNode1\n1800003600,SolNode2\n'
  times['arbys.txt'] = T0 - 3 * DAY
  await retriesAfterAnHour(loadSchedule, [
    [1800000000, 'SolNode1'],
    [1800003600, 'SolNode2']
  ])
})

test('arbitrations: a download is saved as the plain text file and then reused', async () => {
  fetches = []
  fetchOk = true
  fetchBody = '1900000000,SolNode9\n'
  mock.timers.tick(2 * HOUR)
  assert.deepEqual(await loadSchedule(), [[1900000000, 'SolNode9']])
  assert.equal(fetches.length, 1)
  assert.equal(files['arbys.txt'], fetchBody, 'saved as the plain text file it always was')
  fetches = []
  await loadSchedule()
  assert.equal(fetches.length, 0)
})

test('itemMeta: failed download keeps the saved copy, retries after 1 hour', async () => {
  const meta = { foo: { id: '1', name: 'Foo', tags: [], ducats: 0 } }
  files['item-meta.json'] = JSON.stringify({ v: 5, at: T0 - 30 * DAY, meta })
  await retriesAfterAnHour(getItemMeta, meta)
})

test('itemMeta: the update event fires when a download changes the data', async () => {
  let events = 0
  onItemMetaUpdated(() => events++)
  fetchOk = true
  fetchBody = JSON.stringify({
    data: [{ id: '2', slug: 'bar', i18n: { en: { name: 'Bar' } } }]
  })
  mock.timers.tick(8 * DAY)
  const meta = await getItemMeta()
  assert.deepEqual(Object.keys(meta), ['bar'])
  assert.equal(events, 1)
  assert.equal(JSON.parse(files['item-meta.json']).v, 5)
  assert.ok(peekItemMeta())
})

test('syndicate shop: guessed slugs are not kept before the item lookup exists', async () => {
  files['browse-gamedata-2.json'] = JSON.stringify({
    data: { relics: [{}], shop: { Syn: [{ path: '/Lotus/Mod', tradable: true }] } }
  })
  const g = await import('../src/backend/gameData.ts')
  await g.loadRelicData().catch(() => undefined) // the rebuild needs files this test lacks
  const slug = (): string | undefined => g.getSyndicateShop().Syn?.[0]?.slug
  assert.equal(slug(), 'foo_mod') // guessed from the name
  lookup = {
    refToSlug: { '/Lotus/Mod': 'foo_mod_real' },
    slugToRef: {},
    exact: {},
    setPart: {},
    loose: {}
  }
  assert.equal(slug(), 'foo_mod_real', 'rebuilt, not the guessed copy')
  assert.equal(slug(), 'foo_mod_real')
})
