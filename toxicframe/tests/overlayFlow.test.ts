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
const { setPrefs, getPrefs } = await import('../src/backend/appPrefs.ts')
const { sampleRects } = await import('../src/backend/screenDetect.ts')
const {
  getOverlayState,
  syncOverlayWindow,
  toggleInteractive,
  setPanelSize,
  showOverlay,
  hideOverlay
} = await import('../src/backend/overlay.ts')
const { watchScreen, rewardLayout, onGameEvent, GLOW } =
  await import('../src/backend/overlayFlow.ts')
const { readRewards } = await import('../src/backend/rewardReader.ts')

const display = {
  id: '0,0',
  scaleFactor: 1.5,
  bounds: { x: 0, y: 0, width: 2560, height: 1440 },
  widthPx: 2560,
  heightPx: 1440
}
const area = { display, x: 0, y: 0, w: 2560, h: 1440 }
const rects = sampleRects(2560, 1440, 85)
const keys = Object.keys(rects)

let colors: Record<string, [number, number, number]> = {}
let ocrText: string[][] = [['LITH ERA']]
let foreground = true
let panelCalls: string[] = []
let ocrCalls = 0
let released = 0
let blur: (e: { name: string }) => void = () => {}
let moved: (e: { name: string; x: number; y: number }) => void = () => {}
const emits: [string, unknown][] = []

setPlatform({
  foregroundWindow: async () => ({ process: foreground ? 'Warframe' : 'chrome', rect: null }),
  isProcessRunning: async () => true,
  locate: async () => area,
  captureArea: async (): Promise<Shot> => ({
    id: 1,
    width: 2560,
    height: 1440,
    release: () => void released++,
    box: async () => ''
  }),
  ocr: {
    warm: async () => {},
    read: async (_id: number, boxes: unknown[]) => (
      ocrCalls++,
      boxes.map((_, i) => ocrText[i % ocrText.length])
    ),
    colors: async (_id: number, r: unknown[]) =>
      r.map((_, i) => colors[keys[i]] ?? ([0, 0, 0] as [number, number, number]))
  },
  panels: {
    open: async (n: string) => void panelCalls.push(`open ${n}`),
    close: async (n: string) => void panelCalls.push(`close ${n}`),
    show: async (n: string) => void panelCalls.push(`show ${n}`),
    hide: async (n: string) => void panelCalls.push(`hide ${n}`),
    place: async (n: string, r: { x: number; y: number; width: number; height: number }) =>
      void panelCalls.push(`place ${n} ${r.width}x${r.height}`),
    capture: async (n: string, v: boolean) => void panelCalls.push(`capture ${n} ${v}`),
    takeMouse: async (n: string[]) => (panelCalls.push(`take ${n}`), true),
    giveBack: async () => void panelCalls.push('giveBack'),
    onMoved: (cb: typeof moved) => ((moved = cb), () => {}),
    onBlur: (cb: typeof blur) => ((blur = cb), () => {})
  },
  hotkeys: {
    register: async () => true,
    unregister: async () => {},
    isRegistered: async () => true
  },
  dataPath: (...p: string[]) => p.join('/'),
  readText: async () => null,
  writeTextAtomic: async () => {},
  emit: (c: string, p: unknown) => void emits.push([c, p])
} as unknown as Platform)

const PICKER: typeof colors = {
  eqTip: [120, 20, 30],
  eqMid: [10, 10, 10],
  eqText: [100, 20, 30],
  bar: [18, 18, 18]
}
const REWARDS: typeof colors = {
  trackL: [20, 60, 30],
  aboveL: [20, 20, 20],
  trackR: [20, 60, 30],
  aboveR: [20, 20, 20]
}
const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 20))
const tick = async (): Promise<void> => {
  await watchScreen()
  await flush()
}

setPrefs({
  setupDone: true,
  overlayRecommend: true,
  overlayRewards: true,
  overlayRiven: true,
  overlayKeepTabbed: false,
  menuScale: 85,
  overlayPositions: {}
})

test('windows open with the game and close after it', async () => {
  syncOverlayWindow(true)
  await flush()
  assert.deepEqual(panelCalls, ['open recommend', 'open rewards', 'open riven', 'open rivenNew'])
  panelCalls = []
  syncOverlayWindow(false)
  await flush()
  assert.deepEqual(panelCalls, [
    'close recommend',
    'close rewards',
    'close riven',
    'close rivenNew'
  ])
  syncOverlayWindow(true)
  await flush()
  panelCalls = []
})

test('no screen: nothing; picker: recommend with era after one OCR call', async () => {
  colors = {}
  await tick()
  assert.equal(getOverlayState().panel, null)
  assert.equal(ocrCalls, 0)
  colors = PICKER
  await tick() // no EE.log hint: one picker frame is not enough (mid-mission false alarms)
  assert.equal(getOverlayState().panel, null)
  assert.equal(ocrCalls, 0)
  await tick()
  assert.equal(getOverlayState().panel, 'recommend')
  assert.deepEqual(getOverlayState().data, { era: 'Lith' })
  assert.equal(ocrCalls, 1)
  assert.ok(panelCalls.includes('show recommend'))
  assert.equal(released, 3) // every shot is released
  const n = ocrCalls
  await tick() // unchanged screen: no OCR within 2 s
  assert.equal(ocrCalls, n)
})

test('screen gone: panel hides after two misses', async () => {
  colors = {}
  await tick()
  assert.equal(getOverlayState().panel, 'recommend')
  await tick()
  assert.equal(getOverlayState().panel, null)
  assert.ok(panelCalls.includes('hide recommend'))
})

test('picker: a lone hint-less frame never opens it; with the EE.log hint one frame does', async () => {
  colors = PICKER
  await tick()
  colors = {} // the next frame is something else: a mid-mission false alarm
  await tick()
  await tick()
  assert.equal(getOverlayState().panel, null)
  onGameEvent({ type: 'relicPicker' })
  colors = PICKER
  await tick()
  assert.equal(getOverlayState().panel, 'recommend')
  colors = {}
  await tick()
  await tick()
  assert.equal(getOverlayState().panel, null)
  onGameEvent({ type: 'loading' }) // clears the hint for the tests below
})

test('rewards screen: pixels alone never open it, the log does; cards read in one OCR call', async () => {
  colors = REWARDS
  await tick()
  await tick()
  assert.equal(getOverlayState().panel, null) // the track's colours also turn up mid-mission
  onGameEvent({ type: 'rewards' }) // EE.log: "Got rewards"
  await tick()
  assert.equal(getOverlayState().panel, 'rewards')
  assert.deepEqual(getOverlayState().data, { reading: true })
  const before = ocrCalls
  const names = ['Forma Blueprint', 'Burston Prime Stock']
  // 2 cards: boxes 0..1 of the 2-card set read the names, the rest read nothing
  ocrText = [[''], ['Forma Blueprint'], ['Burston Prime Stock'], ['']]
  const read = await readRewards({ menuScale: 85, names, area })
  assert.equal(ocrCalls, before + 1)
  assert.equal(read.count, 2)
  assert.deepEqual(
    read.items.map((i) => i.name),
    names
  )
  ocrText = [['LITH ERA']]
  await new Promise((r) => setTimeout(r, 600)) // no relic data here: the read finds no names
  assert.equal(getOverlayState().panel, null)
  colors = PICKER // the rest runs on the recommend panel
  await tick()
  await tick()
  assert.equal(getOverlayState().panel, 'recommend')
})

test('reward layout is relative to the window and spans the card row', async () => {
  const l = await rewardLayout(3, area)
  assert.equal(l.layout.boxes[0].x, 0)
  assert.equal(l.layout.top, 0)
  assert.ok(l.at.w > 0 && l.layout.boxes[2].x * 1.5 + l.layout.boxes[2].w * 1.5 <= l.at.w + 1)
  assert.ok(l.at.y > 0 && l.at.y < 1440) // under the cards, inside the game area
  // room for the glow on both sides, so the padded row is not cut off at the right
  const sf = area.display.scaleFactor
  const b = l.layout.boxes.at(-1)!
  assert.ok(Math.abs(l.at.w - ((b.x + b.w) * sf + 2 * GLOW * sf)) < 0.01)
})

test('interact takes the mouse for the showing panel; blur gives it back', async () => {
  panelCalls = []
  toggleInteractive()
  await flush()
  assert.equal(getOverlayState().interactive, true)
  assert.ok(panelCalls.includes('take recommend'))
  assert.deepEqual(emits.at(-1), ['panel:interactive', { on: true }])
  await watchScreen() // a panel with the mouse is the front window: no hiding
  assert.equal(getOverlayState().panel, 'recommend')
  blur({ name: 'recommend' })
  await flush()
  assert.equal(getOverlayState().interactive, false)
  assert.ok(panelCalls.includes('giveBack'))
})

test('moved saves the position under the panel/display key; panelSize places with scale', async () => {
  moved({ name: 'recommend', x: 100, y: 200 })
  assert.deepEqual(getPrefs().overlayPositions['recommend@2560x1440'], { x: 100, y: 200 })
  panelCalls = []
  setPanelSize('recommend', 100, 80) // height 80 css px x 1.5
  await flush()
  assert.ok(panelCalls.some((c) => c.startsWith('place recommend') && c.endsWith('x120')))
})

test('alt-tab hides the panel unless "keep overlays" is on', async () => {
  await new Promise((r) => setTimeout(r, 1100)) // the foreground answer is cached for 1 s
  foreground = false
  setPrefs({ overlayKeepTabbed: true })
  await tick()
  assert.equal(getOverlayState().panel, 'recommend')
  setPrefs({ overlayKeepTabbed: false })
  await tick()
  assert.equal(getOverlayState().panel, null)
})

test('tabbed out: a panel the watcher did not open (Settings preview) stays', async () => {
  showOverlay('rewards', { reading: true })
  await tick()
  assert.equal(getOverlayState().panel, 'rewards')
  hideOverlay()
})

test('riven confirm screen: two cards use two windows, all clickable together', async () => {
  const card = { stats: [] }
  panelCalls = []
  showOverlay('riven', { cards: [card], layout: { scale: 1 } })
  await flush()
  assert.ok(panelCalls.includes('show riven') && !panelCalls.includes('show rivenNew'))
  panelCalls = []
  emits.length = 0
  const { setOverlayData } = await import('../src/backend/overlay.ts')
  setOverlayData('riven', { cards: [card, card], layout: { scale: 1 } })
  await flush()
  assert.ok(panelCalls.includes('show rivenNew'))
  assert.deepEqual(
    emits.filter(([c]) => c === 'panel:data').map(([, p]) => (p as { name: string }).name),
    ['riven', 'rivenNew']
  )
  toggleInteractive()
  await flush()
  assert.ok(panelCalls.includes('take riven,rivenNew'))
  blur({ name: 'rivenNew' })
  assert.equal(getOverlayState().interactive, false)
  panelCalls = []
  hideOverlay()
  await flush()
  assert.ok(panelCalls.includes('hide riven') && panelCalls.includes('hide rivenNew'))
})

test('"show overlays in screenshots" is applied before a panel shows', async () => {
  for (const on of [false, true]) {
    setPrefs({ overlayInCapture: on })
    panelCalls = []
    showOverlay('rewards', { reading: true })
    await flush()
    const i = panelCalls.indexOf(`capture rewards ${on}`)
    assert.ok(i >= 0 && i < panelCalls.indexOf('show rewards'))
    hideOverlay()
  }
  setPrefs({ overlayInCapture: false })
})

test('closing the Settings preview hides only the preview, not a real panel', async () => {
  const { overlayHandlers } = await import('../src/backend/handlers/overlay.ts')
  const preview = overlayHandlers['overlay:preview'] as (k: string | null) => Promise<void>
  showOverlay('recommend', { era: 'Lith' }) // kept up while tabbed out
  await preview(null) // Settings opened
  assert.equal(getOverlayState().panel, 'recommend')
  await preview('recommend')
  await preview(null)
  assert.equal(getOverlayState().panel, null)
})

test('riven screen: the panel outlasts the roll animation (~3 s of misses), then hides', async () => {
  const fx = JSON.parse(
    (await import('node:fs')).readFileSync(
      new URL('./fixtures/screens/riven-cycle.json', import.meta.url),
      'utf8'
    )
  ) as { colors: typeof colors }
  foreground = true
  await new Promise((r) => setTimeout(r, 1100)) // the foreground answer is cached ~1 s
  colors = fx.colors
  await tick() // screen is now the riven Cycle screen (the read itself may fail without data)
  showOverlay('riven', { cards: [{ stats: [] }], layout: { scale: 1 } })
  colors = {}
  for (let i = 0; i < 5; i++) {
    await tick()
    assert.equal(getOverlayState().panel, 'riven', `miss ${i + 1}`)
  }
  await tick()
  assert.equal(getOverlayState().panel, null)
})
