import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, existsSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { registerHooks } from 'module'

const dir = mkdtempSync(join(tmpdir(), 'eelog-'))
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
setPlatform({ dataPath: (...p: string[]) => join(dir, ...p), emit: () => {} } as unknown as never)
const { arbiReplay, getArbiState } = await import('../src/backend/arbiTracker.ts')
const { gameEventFromLine } = await import('../src/backend/gameEvents.ts')

const fixDir = join(import.meta.dirname, 'fixtures', 'eelog')
const names = readdirSync(fixDir)
  .filter((f) => f.endsWith('.log'))
  .map((f) => f.slice(0, -4))

for (const name of names) {
  test(`EE.log replay: ${name}`, () => {
    const text = readFileSync(join(fixDir, `${name}.log`), 'utf8')
    // replay never saves, so the run history stays empty; the final state carries the run
    arbiReplay(text)
    const gameEvents = text.split('\n').flatMap((l) => gameEventFromLine(l) ?? [])
    // JSON round trip drops unset (undefined) fields, as the expected file does
    const actual = JSON.parse(JSON.stringify({ arbiState: getArbiState(), gameEvents }))
    // a replayed run's wall-clock times depend on Date.now(), so they are not compared
    const strip = (o: { arbiState: { run?: { droneTimes?: unknown } | null } }): void => {
      if (o.arbiState.run) delete o.arbiState.run.droneTimes
    }
    strip(actual)
    const file = join(fixDir, `${name}.expected.json`)
    if (!existsSync(file)) {
      writeFileSync(file, JSON.stringify(actual, null, 2) + '\n')
      assert.fail(`${name}.expected.json was missing and has been written: review and re-run`)
    }
    assert.deepEqual(actual, JSON.parse(readFileSync(file, 'utf8')))
  })
}
