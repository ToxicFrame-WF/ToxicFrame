import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createExportStore,
  isPlaceholderIcon,
  type ExportMeta,
  type Fetched
} from '../src/backend/browseExportsCore.ts'

const DAY = 24 * 60 * 60 * 1000
function setup(fetched: (etag?: string) => Fetched = () => ({ text: '{}', etag: '"a"' })): {
  store: ReturnType<typeof createExportStore>
  calls: (string | undefined)[]
  metas: Map<string, ExportMeta>
  clock: { t: number }
} {
  const clock = { t: 1_000_000 }
  const calls: (string | undefined)[] = []
  const metas = new Map<string, ExportMeta>()
  const texts = new Map<string, string>()
  const store = createExportStore({
    fetch: async (_n, etag) => {
      calls.push(etag)
      await Promise.resolve()
      return fetched(etag)
    },
    readMeta: (n) => metas.get(n) ?? null,
    readText: (n) => texts.get(n)!,
    write: (n, text, meta) => {
      if (text !== null) texts.set(n, text)
      metas.set(n, meta)
    },
    now: () => clock.t
  })
  return { store, calls, metas, clock }
}

test('concurrent readers share one download, a fresh file is not fetched again', async () => {
  const { store, calls } = setup()
  const versions = await Promise.all([store.ensure('X'), store.ensure('X'), store.ensure('X')])
  assert.deepEqual(versions, ['"a"', '"a"', '"a"'])
  await store.ensure('X')
  assert.equal(calls.length, 1)
})

test('an old file is checked with its ETag and kept when unchanged', async () => {
  const { store, calls, metas, clock } = setup((etag) =>
    etag ? { notModified: true } : { text: '{"k":1}', etag: '"a"' }
  )
  await store.ensure('X')
  clock.t += 8 * DAY
  assert.equal(await store.ensure('X'), '"a"')
  assert.deepEqual(calls, [undefined, '"a"'])
  assert.equal(metas.get('X')!.at, clock.t) // age restarted, version the same
  assert.deepEqual(await store.read('X'), { k: 1 })
})

test('a new game patch is picked up within the hour, not the week', async () => {
  const { store, calls, clock } = setup((etag) =>
    etag ? { text: '{"k":2}', etag: '"b"' } : { text: '{"k":1}', etag: '"a"' }
  )
  await store.ensure('X')
  clock.t += 30 * 60 * 1000
  await store.ensure('X')
  assert.equal(calls.length, 1) // fresh for half an hour
  clock.t += 31 * 60 * 1000
  assert.equal(await store.ensure('X'), '"b"')
  assert.deepEqual(await store.read('X'), { k: 2 })
})

test('a failed refresh keeps the old copy and backs off; no copy means an error', async () => {
  let fail = false
  const { store, calls, clock } = setup(() => {
    if (fail) throw new Error('offline')
    return { text: '{}', etag: '"a"' }
  })
  await store.ensure('X')
  fail = true
  clock.t += 8 * DAY
  assert.equal(await store.ensure('X'), '"a"')
  await store.ensure('X')
  assert.equal(calls.length, 2) // second call within the backoff did not fetch
  await assert.rejects(store.ensure('Y'))
  clock.t += 61 * 60 * 1000 // the retry comes after an hour
  await store.ensure('X')
  assert.equal(calls.length, 4)
})

test('a changed download replaces the saved version, a failed one keeps it', async () => {
  let etag = '"a"'
  let fail = false
  const { store, metas, clock } = setup(() => {
    if (fail) throw new Error('offline')
    return { text: '{}', etag }
  })
  await store.ensure('X')
  clock.t += 8 * DAY
  etag = '"b"'
  assert.equal(await store.ensure('X'), '"b"')
  fail = true
  clock.t += 8 * DAY
  assert.equal(await store.ensure('X'), '"b"')
  assert.equal(metas.get('X')!.version, '"b"')
})

test('the shared arcane stand-in picture is no icon, real ones are', () => {
  assert.equal(
    isPlaceholderIcon(
      '/Lotus/Interface/Icons/CosmeticEnhancers/Arcanes/Projections/ArcaneProjectionCT.png'
    ),
    true
  )
  assert.equal(
    isPlaceholderIcon('/Lotus/Interface/Icons/StoreIcons/Primes/StyanaxPrime.png'),
    false
  )
})
