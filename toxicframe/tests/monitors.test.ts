import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fitInto, monitorLabels, titleBarOnScreen } from '../src/renderer/src/monitors.ts'

// the owner's setup: 1080p | 1440p (main) | 1080p
const left = { x: -1920, y: 0, width: 1920, height: 1080 }
const mid = { x: 0, y: 0, width: 2560, height: 1440 }
const right = { x: 2560, y: 0, width: 1920, height: 1080 }

test('monitorLabels: sides from the main monitor, duplicates told apart', () => {
  const screens = [
    { name: '\\\\.\\DISPLAY1', rect: mid, area: mid, primary: true },
    { name: '\\\\.\\DISPLAY2', rect: left, area: left, primary: false },
    { name: '\\\\.\\DISPLAY3', rect: right, area: right, primary: false }
  ]
  assert.deepEqual(
    monitorLabels(screens).map((m) => m.label),
    ['Main (2560×1440)', 'Left (1920×1080)', 'Right (1920×1080)']
  )
  const two = monitorLabels([
    screens[0],
    screens[2],
    {
      name: '\\\\.\\DISPLAY4',
      rect: { ...right, x: 4480 },
      area: { ...right, x: 4480 },
      primary: false
    }
  ])
  assert.deepEqual(
    two.map((m) => m.label),
    ['Main (2560×1440)', 'Right (1920×1080) DISPLAY3', 'Right (1920×1080) DISPLAY4']
  )
})

test('fitInto: a 1440p-sized window shrinks onto a 1080p monitor, fully on it', () => {
  assert.deepEqual(fitInto({ width: 2560, height: 1440 }, left), left)
  assert.deepEqual(fitInto({ width: 1200, height: 800 }, right), {
    x: 2560 + 360,
    y: 140,
    width: 1200,
    height: 800
  })
})

test('titleBarOnScreen: the reported bug (title bar above the top) is caught', () => {
  const areas = [left, mid, right]
  assert.equal(titleBarOnScreen({ x: -1920, y: -200, width: 2560, height: 1440 }, areas), false)
  assert.equal(titleBarOnScreen({ x: 9000, y: 100, width: 800, height: 600 }, areas), false)
  assert.equal(titleBarOnScreen({ x: 100, y: 100, width: 800, height: 600 }, areas), true)
  assert.equal(titleBarOnScreen({ x: -8, y: -8, width: 2576, height: 1416 }, areas), true)
})
