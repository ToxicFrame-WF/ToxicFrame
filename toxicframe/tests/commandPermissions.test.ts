// Every Rust command must have a generated permission (build.rs) granted to a window
// (capabilities/*.json); a missing one only fails at run time ("not allowed").
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const dir = new URL('../src-tauri/', import.meta.url)
const read = (p: string): string => readFileSync(new URL(p, dir), 'utf8')
const handlers = [
  ...(/generate_handler!\[([^\]]*)\]/.exec(read('src/lib.rs'))?.[1] ?? '').matchAll(/::(\w+)/g)
].map((m) => m[1])
const built = [...read('build.rs').matchAll(/"(\w+)"/g)].map((m) => m[1])
const granted = readdirSync(new URL('capabilities/', dir)).flatMap(
  (f) => (JSON.parse(read(`capabilities/${f}`)) as { permissions: unknown[] }).permissions
)

test('every command is in build.rs and granted in a capability', () => {
  assert.ok(handlers.length > 20)
  for (const c of handlers) {
    assert.ok(built.includes(c), `${c} missing from build.rs`)
    assert.ok(granted.includes(`allow-${c.replace(/_/g, '-')}`), `allow-${c} not granted`)
  }
})
