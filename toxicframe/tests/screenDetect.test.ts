import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { detect, sampleRects, type Rgb } from '../src/backend/screenDetect.ts'

// Colours sampled by scripts/sample-colors.ts from real 2560x1440 screenshots (menu scale 85).
const dir = join(import.meta.dirname, 'fixtures', 'screens')
const fixtures = readdirSync(dir).filter((f) => f.endsWith('.json'))

test('fixtures exist', () => assert.ok(fixtures.length >= 15))

for (const f of fixtures) {
  test(`detects ${f}`, () => {
    const j = JSON.parse(readFileSync(join(dir, f), 'utf8'))
    assert.deepEqual(
      Object.keys(j.colors).sort(),
      Object.keys(sampleRects(j.width, j.height, j.menuScale)).sort()
    )
    assert.equal(detect(j.colors, {}), j.expected)
    // a hint for another screen never changes a clear answer
    if (j.expected !== 'none') {
      assert.equal(
        detect(j.colors, { logScreen: j.expected === 'rewards' ? 'picker' : 'rewards' }),
        j.expected
      )
    }
  })
}

test('a log hint with no pixel cue stays none', () => {
  const j = JSON.parse(readFileSync(join(dir, 'loading.json'), 'utf8'))
  assert.equal(detect(j.colors, { logScreen: 'picker' }), 'none')
  assert.equal(detect(j.colors, { logScreen: 'rewards' }), 'none')
})

test('synthetic flat screens are none', () => {
  const keys = Object.keys(sampleRects(2560, 1440, 85))
  const flat = (c: Rgb): Record<string, Rgb> => Object.fromEntries(keys.map((k) => [k, c]))
  for (const c of [
    [0, 0, 0],
    [180, 20, 20],
    [120, 60, 200],
    [255, 255, 255]
  ] as Rgb[]) {
    assert.equal(detect(flat(c), {}), 'none')
    assert.equal(detect(flat(c), { logScreen: 'picker' }), 'none')
  }
})

test('rects scale with width and menu scale', () => {
  const a = sampleRects(2560, 1440, 85)
  const b = sampleRects(1920, 1080, 85)
  assert.equal(b.eqText.x, Math.round(a.eqText.x * 0.75))
  assert.equal(sampleRects(2560, 1440, 100).eqText.x, Math.round((a.eqText.x * 100) / 85))
})

test('riven opened from chat, as the live capture sees it (brighter and bluer than F6 shots)', () => {
  // recorded live 2026-12-08, Vitruvian; the F6 shot of the same screen has 37,38,47
  assert.equal(
    detect({ cardL: [44, 45, 61], cardR: [44, 44, 61], cardBar: [42, 40, 51] }, {}),
    'rivenChat'
  )
})

test('riven button with the mouse over it (pink glowing tips) is still the riven screen', () => {
  // recorded live: the tips glow while the cursor is on Cycle/Confirm
  for (const [l, r] of [
    [
      [246, 122, 150],
      [249, 124, 157]
    ],
    [
      [241, 40, 62],
      [243, 40, 63]
    ],
    [
      [246, 77, 108],
      [248, 77, 108]
    ]
  ] as [number, number, number][][])
    assert.equal(
      detect({ rvTipL: l, rvTipR: r, rvInL: [14, 14, 15], rvInR: [15, 14, 16] }, {}),
      'rivenCycle'
    )
})
