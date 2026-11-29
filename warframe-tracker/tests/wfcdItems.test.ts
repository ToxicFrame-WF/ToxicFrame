import test from 'node:test'
import assert from 'node:assert/strict'
import Items from '@wfcd/items'
import { wfcdItems } from '../src/main/wfcdItems.ts'

// the shared slices must equal what a per-call `new Items({ category })` returned
test('category slices match new Items({ category })', () => {
  for (const cats of [
    ['Relics'],
    ['Primary', 'Secondary'],
    ['SentinelWeapons'],
    ['Mods', 'Arcanes']
  ]) {
    const want = (
      new Items({ category: cats as never }) as unknown as { uniqueName: string }[]
    ).map((i) => i.uniqueName)
    assert.deepEqual(
      wfcdItems(cats).map((i) => i.uniqueName),
      want,
      cats.join()
    )
  }
})
