import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'module'
import type { Platform, Shot } from '../src/backend/platform/platform.ts'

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
const { readBoxes, shotColors } = await import('../src/backend/ocr.ts')

test('readBoxes / shotColors pass the shot id and skip empty requests', async () => {
  const calls: unknown[] = []
  setPlatform({
    ocr: {
      warm: async () => {},
      read: async (id, boxes) => (calls.push(['read', id, boxes.length]), boxes.map(() => ['x'])),
      colors: async (id, rects) => (calls.push(['colors', id]), rects.map(() => [1, 2, 3]))
    }
  } as unknown as Platform)
  const shot = { id: 7, width: 1, height: 1 } as Shot
  const b = { x: 0, y: 0, w: 1, h: 1, scale: 2, invert: false }
  assert.deepEqual(await readBoxes(shot, [b, b]), [['x'], ['x']])
  assert.deepEqual(await shotColors(shot, [{ x: 0, y: 0, w: 1, h: 1 }]), [[1, 2, 3]])
  assert.deepEqual(await readBoxes(shot, []), [])
  assert.deepEqual(calls, [
    ['read', 7, 2],
    ['colors', 7]
  ])
})
