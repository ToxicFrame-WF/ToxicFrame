import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'module'
import { EventEmitter } from 'events'
import { mockExports } from './mockExports.ts'

// fake PowerShell for the Electron wrapper: records writes, can emit EPIPE on stdin
const writes: string[] = []
const stdin = Object.assign(new EventEmitter(), { write: (l: string) => writes.push(l.trim()) })
const out = new EventEmitter() as EventEmitter & { setEncoding: () => void }
out.setEncoding = () => undefined
const proc = Object.assign(new EventEmitter(), { stdin, stdout: out, kill: () => undefined })
mock.module(
  'child_process',
  mockExports({
    execFile: () => undefined,
    spawn: () => {
      setImmediate(() => out.emit('data', '{"ready":true}\n'))
      return proc
    }
  })
)
mock.module(
  'electron',
  mockExports({
    app: { getPath: () => process.env.TEMP ?? '/tmp' },
    BrowserWindow: class {},
    desktopCapturer: {},
    globalShortcut: {},
    nativeImage: {},
    screen: {}
  })
)
mock.module('@electron-toolkit/utils', mockExports({ is: { dev: false } }))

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
const { setPlatform } = await import('../src/main/platform/platform.ts')
const { ocrImage, shutdownOcr } = await import('../src/main/ocr.ts')

// fake OCR child: records what is sent; the test answers by hand
const sent: string[] = []
let line: (l: string) => void = () => undefined
let exit: () => void = () => undefined
let starts = 0
let real: { start(): Promise<void>; send(l: string): void; stop(): void } | null = null // set by the last test
setPlatform({
  ocrProcess: {
    start: async () => (real ? real.start() : void starts++),
    send: (l: string) => (real ? real.send(l) : void sent.push(l)),
    stop: () => real?.stop(),
    onLine: (cb: (l: string) => void) => (line = cb),
    onExit: (cb: () => void) => (exit = cb)
  }
} as never)

test('::fg is sent while a reward job is unanswered; answers come back in order', async () => {
  const job = ocrImage('x.png', 5000)
  await new Promise((r) => setTimeout(r, 20))
  const fg = ocrImage('::fg', 5000)
  await new Promise((r) => setTimeout(r, 20))
  assert.deepEqual(sent, ['x.png', '::fg'])
  line('{"lines":["a"]}')
  line('{"lines":["Warframe"]}')
  assert.equal((await job).text, 'a')
  assert.equal((await fg).text, 'Warframe')
})

test('a child that died is restarted and the job retried once', async () => {
  sent.length = 0
  const job = ocrImage('y.png', 5000)
  await new Promise((r) => setTimeout(r, 20))
  exit() // died with the job pending
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(starts, 2)
  assert.deepEqual(sent, ['y.png', 'y.png'])
  line('{"lines":["b"]}')
  assert.equal((await job).text, 'b')
  shutdownOcr()
})

test('Electron wrapper: EPIPE on stdin is swallowed and ::fg is written while a job is unanswered', async () => {
  const { electronNative } = await import('../src/main/platform/electronNative.ts')
  // ocr.ts wires its callbacks once, so route the real wrapper through the same fake
  electronNative.ocrProcess.onLine((l) => line(l))
  electronNative.ocrProcess.onExit(() => exit())
  real = electronNative.ocrProcess
  writes.length = 0
  const job = ocrImage('x.png', 5000)
  await new Promise((r) => setTimeout(r, 20))
  stdin.emit('error', new Error('EPIPE')) // would throw if nobody listens
  const fg = ocrImage('::fg', 5000)
  await new Promise((r) => setTimeout(r, 20))
  assert.deepEqual(writes, ['x.png', '::fg'])
  out.emit('data', '{"lines":["a"]}\n{"lines":["Warframe"]}\n')
  assert.equal((await job).text, 'a')
  assert.equal((await fg).text, 'Warframe')
  shutdownOcr()
})
