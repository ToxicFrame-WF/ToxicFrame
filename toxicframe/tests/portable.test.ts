import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'

// Backend code that runs in the Tauri webview must stay free of Electron and Node built-ins.
const root = resolve(import.meta.dirname, '..')
const entries = [
  ...readdirSync(join(root, 'src/backend/handlers'))
    .filter((f) => f.endsWith('.ts'))
    .map((f) => join(root, 'src/backend/handlers', f)),
  join(root, 'src/renderer/src/platform/backend.ts')
]
// Browser-safe npm packages; a new one fails the test until added here with a reason.
const allowed = [
  [/^@tauri-apps\//, 'Tauri webview API'],
  [/^lzma\/src\/lzma-d-min\.js$/, 'pure-JS LZMA decoder for the Public Export index']
] as const
const forbidden =
  /^(node:|electron$|@electron-toolkit\/|(fs|fs\/promises|path|os|child_process|crypto|zlib|net|http|https|url|worker_threads|stream|buffer|events|util)$)/

function resolveFile(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec)
  const noExt = base.replace(/\.(ts|tsx|js)$/, '')
  for (const c of [base, `${noExt}.ts`, `${noExt}.tsx`, join(base, 'index.ts')]) {
    if (/\.tsx?$/.test(c) && existsSync(c)) return c
  }
  return null
}

function specifiers(file: string): string[] {
  const src = readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
  const out: string[] = []
  const re =
    /(?:^|[\s;])(import|export)\s+(type\s+)?([^'"`;]*?\s+from\s+)?['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g
  for (const m of src.matchAll(re)) {
    if (m[2]) continue
    if (m[1] === 'export' && !m[3]) continue
    out.push(m[4] ?? m[5])
  }
  return out
}

test('Tauri backend modules import no Electron or Node built-ins', () => {
  const seen = new Set<string>()
  const problems: string[] = []
  const name = (f: string): string =>
    f
      .slice(root.length + 1)
      .replaceAll(sep, '/')
      .replace(/^src\/(backend\/|renderer\/src\/)?/, '')
  const walk = (file: string, chain: string[]): void => {
    if (seen.has(file)) return
    seen.add(file)
    const here = [...chain, name(file)]
    for (const spec of specifiers(file)) {
      if (spec.endsWith('.json') && existsSync(join(dirname(file), spec))) continue
      if (spec.startsWith('.')) {
        const next = resolveFile(file, spec)
        if (next) walk(next, here)
        else problems.push(`${here.join(' → ')} imports unresolved '${spec}'`)
      } else if (forbidden.test(spec)) {
        problems.push(`${here.join(' → ')} imports '${spec}'`)
      } else if (!allowed.some(([re]) => re.test(spec))) {
        problems.push(`${here.join(' → ')} imports unlisted package '${spec}'`)
      }
    }
  }
  entries.forEach((e) => walk(e, []))
  assert.deepEqual(problems, [], `\n${problems.join('\n')}`)
})
