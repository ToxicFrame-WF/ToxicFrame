import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { withFallback } from '../src/backend/pictureUrl.ts'
import { pictureCandidates } from '../src/renderer/src/pictureUrl.ts'

const B = 'https://browse.wf/a/B.png'
const D = 'https://content.warframe.com/PublicExport/a/B.png!00_x-y'
const cases: { picture: string; fallback: string | null; packed: string; candidates: string[] }[] =
  JSON.parse(readFileSync(new URL('./fixtures/pictureUrl.json', import.meta.url), 'utf8'))

test('shared fixture: both halves of the #fb= format agree', () => {
  for (const c of cases) {
    assert.equal(withFallback(c.picture, c.fallback ?? undefined), c.packed)
    assert.deepEqual(pictureCandidates(c.packed), c.candidates)
  }
})
test('fallback rides in the URL and comes back as the second candidate', () => {
  assert.deepEqual(pictureCandidates(withFallback(B, D)), [B, D])
})
test('no fallback, same fallback or no URL add nothing', () => {
  assert.equal(withFallback(B), B)
  assert.equal(withFallback(B, B), B)
  assert.deepEqual(pictureCandidates(B), [B])
  assert.deepEqual(pictureCandidates(undefined), [])
})
