import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pictureCandidates, withFallback } from '../src/backend/pictureUrl.ts'

const B = 'https://browse.wf/a/B.png'
const D = 'https://content.warframe.com/PublicExport/a/B.png!00_x-y'

test('fallback rides in the URL and comes back as the second candidate', () => {
  assert.deepEqual(pictureCandidates(withFallback(B, D)), [B, D])
})
test('no fallback, same fallback or no URL add nothing', () => {
  assert.equal(withFallback(B), B)
  assert.equal(withFallback(B, B), B)
  assert.deepEqual(pictureCandidates(B), [B])
  assert.deepEqual(pictureCandidates(undefined), [])
})
