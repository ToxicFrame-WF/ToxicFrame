import { test } from 'node:test'
import assert from 'node:assert/strict'
import { placePanel, positionKey } from '../src/backend/panelPlace.ts'
import type { DisplayInfo, GameArea } from '../src/backend/platform/platform.ts'

const disp = (scaleFactor: number): DisplayInfo => ({
  id: 'd',
  scaleFactor,
  bounds: { x: 1920, y: 0, width: 2560, height: 1440 },
  widthPx: 2560,
  heightPx: 1440
})
const game = (d: DisplayInfo): GameArea => ({ display: d, x: 0, y: 0, w: 2560, h: 1440 })
const size = { w: 400, h: 300 }

test('positionKey', () => {
  assert.equal(positionKey('riven', disp(1)), 'riven@2560x1440')
})

for (const sf of [1, 1.5]) {
  test(`default spots at scale ${sf}`, () => {
    const d = disp(sf)
    const g = game(d)
    const rec = placePanel('recommend', size, d, g)
    assert.equal(rec.x + rec.width, 1920 + 2560 - Math.round(16 * sf)) // top-right
    assert.ok(rec.y < 300)
    // the old overlay's riven spots: left edge, new roll at the right edge, 458/1440 down
    const riv = placePanel('riven', size, d, g)
    assert.equal(riv.x, 1920 + 24)
    assert.equal(placePanel('rivenNew', size, d, g).x, 1920 + 2560 - 24 - 400)
    assert.equal(riv.y - d.bounds.y, 458)
    const rew = placePanel('rewards', size, d, g)
    assert.equal(rew.x, 1920 + 1080)
    assert.ok(rew.y > 800)
  })
}

test('saved position wins and is clamped onto the display', () => {
  const d = disp(1)
  const g = game(d)
  assert.deepEqual(placePanel('rewards', size, d, g, { x: 2000, y: 100 }), {
    x: 2000,
    y: 100,
    width: 400,
    height: 300
  })
  const off = placePanel('rewards', size, d, g, { x: 99999, y: -50 })
  assert.equal(off.x, 1920 + 2560 - 400)
  assert.equal(off.y, 0)
})
