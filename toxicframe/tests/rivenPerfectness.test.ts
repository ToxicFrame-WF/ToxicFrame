import { test } from 'node:test'
import assert from 'node:assert/strict'
import { perfectness } from '../src/renderer/src/rivens.ts'

const M = 2 ** 30

test('perfectness averages rolls and inverts the negative stat', () => {
  assert.equal(perfectness({ buffRolls: [M, M], curseRolls: [0] }), 100)
  assert.equal(perfectness({ buffRolls: [0, 0], curseRolls: [M] }), 0)
  assert.equal(perfectness({ buffRolls: [M / 2], curseRolls: [] }), 50)
})

test('perfectness is undefined without roll data', () => {
  assert.equal(perfectness({ buffRolls: [], curseRolls: [] }), undefined)
})
