import test from 'node:test'
import assert from 'node:assert/strict'
import { pictureCandidates } from '../src/main/pictureCandidates.ts'

test('browse.wf first, then the @wfcd picture, empty ones dropped', () => {
  assert.deepEqual(pictureCandidates('https://browse.wf/a.png', 'a.png'), [
    'https://browse.wf/a.png',
    'https://cdn.warframestat.us/img/a.png'
  ])
  assert.deepEqual(pictureCandidates(undefined, 'a.png'), ['https://cdn.warframestat.us/img/a.png'])
  assert.deepEqual(pictureCandidates(), [])
})

test('the @wfcd picture matching the browse.wf file goes first', () => {
  // a Styanax Prime Blueprint reward: browse.wf has the frame icon, @wfcd a generic blueprint
  assert.deepEqual(
    pictureCandidates(
      'https://browse.wf/Lotus/Interface/Icons/StoreIcons/Primes/StyanaxPrime.png',
      'blueprint.png',
      'StyanaxPrime.png'
    ),
    [
      'https://browse.wf/Lotus/Interface/Icons/StoreIcons/Primes/StyanaxPrime.png',
      'https://cdn.warframestat.us/img/StyanaxPrime.png',
      'https://cdn.warframestat.us/img/blueprint.png'
    ]
  )
  // no match: the given order stays, duplicates once
  assert.deepEqual(pictureCandidates('https://browse.wf/x.png', 'b.png', 'c.png', 'b.png'), [
    'https://browse.wf/x.png',
    'https://cdn.warframestat.us/img/b.png',
    'https://cdn.warframestat.us/img/c.png'
  ])
})
