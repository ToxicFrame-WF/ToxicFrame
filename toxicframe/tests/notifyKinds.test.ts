import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { RENDERER_KINDS } from '../src/backend/notify.ts'

// every kind the page sends with window.api.notify must pass the backend's check, or it is
// dropped without a word (fissure alerts were, at first)
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : []
  })

test('every notification kind the renderer sends is allowed', () => {
  const sent = new Set<string>()
  for (const f of files('src/renderer/src'))
    for (const m of readFileSync(f, 'utf8').matchAll(/api\.notify\(\{\s*kind: '(\w+)'/g))
      sent.add(m[1])
  assert.ok(sent.has('fissure') && sent.has('cycle'))
  for (const k of sent) assert.ok(RENDERER_KINDS.includes(k), `${k} is dropped by notify:send`)
})
