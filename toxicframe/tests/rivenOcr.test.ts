// Riven screens end to end, minus the OCR engine itself: readRivenTexts must ask for the boxes
// that src-tauri's `reads_riven_fixtures` test runs real Windows OCR on, and the text that OCR
// read (recorded in fixtures/riven/ocr.json) must parse into the riven on the screenshot.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'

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
const { readRivenTexts } = await import('../src/backend/rewardReader.ts')
const { parseRivenText } = await import('../src/backend/rivenParse.ts')
const { parseCycleCost } = await import('../src/renderer/src/rivenPlan.ts')

type Fixture = { boxes: unknown[]; read: Record<string, string[][]> }
const fx = JSON.parse(
  readFileSync(new URL('./fixtures/riven/ocr.json', import.meta.url), 'utf8')
) as Fixture

let file = ''
const asked: unknown[][] = []
setPlatform({
  ocr: { read: async (_id: number, boxes: unknown[]) => (asked.push(boxes), fx.read[file]) }
} as never)

// the screenshots are 2560x1440 at menu scale 85
const read = (f: string): ReturnType<typeof readRivenTexts> => {
  file = f
  return readRivenTexts({ id: 1, width: 2560, height: 1440 } as never, 85)
}
const WEAPONS = ['Skiajati', 'Skana', 'Kuva Skana']
const stats = (lines: string[]): [string, number][] =>
  parseRivenText(lines, WEAPONS).stats.map((s) => [
    s.label.toLowerCase(),
    Math.round(s.value * 1000) / 1000
  ])

test('the reader asks for the boxes the Rust OCR test reads', async () => {
  asked.length = 0
  await read('skiajati-cycle.png')
  assert.deepEqual(asked, [fx.boxes])
})

test('riven cycle screen: Skiajati Locti-cronitio', async () => {
  const r = await read('skiajati-cycle.png')
  const p = parseRivenText(r.now, WEAPONS)
  assert.equal(p.weapon, 'Skiajati')
  assert.equal(p.name, 'Skiajati Locti-cronitio')
  assert.deepEqual(stats(r.now), [
    ['range', 2.3],
    ['electricity', 0.914],
    ['attack speed', 0.598],
    ['damage to infested', -0.41]
  ])
  assert.equal(r.cost, 7000) // locked: double the 3,500 step
})

test('riven confirm screen: new card is read, old card on the left', async () => {
  const r = await read('skiajati-confirm.png')
  const p = parseRivenText(r.now, WEAPONS)
  assert.equal(p.name, 'Skiajati Vexi-loctium')
  assert.deepEqual(stats(r.now), [
    ['range', 2.3],
    ['initial combo', 25.2],
    ['electricity', 1.09],
    ['status chance', -0.755]
  ])
  assert.equal(parseRivenText(r.old, WEAPONS).name, 'Skiajati Locti-cronitio')
})

test('cycle price: icon noise and o-for-0 read, made-up prices dropped', () => {
  assert.equal(parseCycleCost('CYCLE FOR {—7,000'), 7000)
  assert.equal(parseCycleCost('CYCLE FOR • 3,5oo'), 3500)
  assert.equal(parseCycleCost('CYCLE FOR 900'), 900)
  assert.equal(parseCycleCost('CYCLE FOR Sa,ooo'), undefined) // a lost digit
  assert.equal(parseCycleCost('CYCLE FOR 1 3,500'), undefined) // noise digit: off the ladder
  assert.equal(parseCycleCost('CONFIRM'), undefined)
})
