import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'events'
import { registerHooks } from 'module'

// fake PowerShell: records what is written; the test answers by hand
const writes: string[] = []
const stdin = Object.assign(new EventEmitter(), { write: (l: string) => writes.push(l.trim()) })
const out = new EventEmitter() as EventEmitter & { setEncoding: () => void }
out.setEncoding = () => undefined
const proc = Object.assign(new EventEmitter(), { stdin, stdout: out, kill: () => undefined })
mock.module('child_process', {
  namedExports: {
    execFile: () => undefined,
    spawn: () => {
      setImmediate(() => out.emit('data', '{"ready":true}\n'))
      return proc
    }
  }
})
mock.module('electron', { namedExports: { app: { getPath: () => process.env.TEMP ?? '/tmp' } } })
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
const { ocrImage, shutdownOcr } = await import('../src/main/ocr.ts')

test('stdin errors are swallowed and ::fg is written while a reward job is unanswered', async () => {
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
