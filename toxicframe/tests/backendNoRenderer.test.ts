import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

// The backend must not take rules from the renderer; only types (import type, api.d) may cross.
const root = resolve(import.meta.dirname, '..')
const backend = join(root, 'src/backend')

// `import type` / `export type` are skipped; `import { type A, b }` is caught by onlyTypes below.
function specifiers(src: string): string[] {
  const clean = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const re =
    /(?:^|[\s;])(import|export)\s+(type\s+)?([^'"`;]*?\s+from\s+)?['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g
  const out: string[] = []
  for (const m of clean.matchAll(re)) {
    if (m[2]) continue
    if (m[1] === 'export' && !m[3]) continue
    out.push(m[4] ?? m[5])
  }
  return out
}

// `import { type A, type B } from` pulls in no code either.
const onlyTypes = (src: string, spec: string): boolean => {
  const i = src.indexOf(`'${spec}'`)
  const m = /import\s*\{([^}]*)\}\s*from\s*$/.exec(src.slice(0, i))
  return !!m && m[1].split(',').every((p) => !p.trim() || /^type\s/.test(p.trim()))
}
const offenders = (src: string): string[] =>
  specifiers(src).filter((s) => /(^|\/)renderer\/src(\/|$)/.test(s) && !onlyTypes(src, s))

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []
  )
}

test('backend files import nothing but types from the renderer', () => {
  const problems = files(backend).flatMap((f) =>
    offenders(readFileSync(f, 'utf8')).map(
      (s) => `${f.slice(root.length + 1)} imports '${s}' from the renderer`
    )
  )
  assert.deepEqual(problems, [], `\n${problems.join('\n')}`)
})

test('the guard catches a bad import and allows type-only ones', () => {
  assert.deepEqual(offenders(`import { a } from '../renderer/src/rivens'`), [
    '../renderer/src/rivens'
  ])
  assert.deepEqual(offenders(`import { type A, b } from '../renderer/src/x.ts'`), [
    '../renderer/src/x.ts'
  ])
  assert.deepEqual(offenders(`import type { A } from '../renderer/src/api.d'`), [])
  assert.deepEqual(offenders(`import { type A, type B } from '../renderer/src/api.d'`), [])
})
