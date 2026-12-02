import test from 'node:test'
import assert from 'node:assert/strict'
import { vaultedItems } from '../src/backend/masteryCore.ts'

test('vaultedItems: vaulted when every relic with a part is vaulted, or none drops it', () => {
  const relics = [
    {
      vaulted: true,
      rewards: [{ item: 'Saryn Prime Chassis Blueprint' }, { item: 'Forma Blueprint' }]
    },
    { vaulted: true, rewards: [{ item: 'Saryn Prime Systems' }] },
    { vaulted: true, rewards: [{ item: 'Mag Prime Systems' }] },
    { vaulted: false, rewards: [{ item: '2X Mag Prime Neuroptics' }] }
  ]
  const v = vaultedItems(['Saryn Prime', 'Mag Prime', 'Ash Prime'], relics)
  assert.deepEqual([...v], ['Saryn Prime', 'Ash Prime'])
})
