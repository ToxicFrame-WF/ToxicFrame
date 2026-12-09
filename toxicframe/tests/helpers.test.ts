import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as be from '../src/backend/rivenStats.ts'
import { validateAccelerator as beAccel } from '../src/backend/hotkeyRules.ts'
import { localDay as beDay } from '../src/backend/localDay.ts'
import { statName, formatStat } from '../src/renderer/src/rivens.ts'
import { tagOf } from '../src/renderer/src/rivenFilter.ts'
import { validateAccelerator } from '../src/renderer/src/hotkeys.ts'
import { localDay } from '../src/renderer/src/localDay.ts'

type Case = { args: unknown[]; out: unknown; tz?: string }
const fx: Record<string, Case[]> = JSON.parse(
  readFileSync(new URL('./fixtures/helpers.json', import.meta.url), 'utf8')
)
type Fn = (...a: never[]) => unknown
const copies: Record<string, [Fn, Fn]> = {
  statName: [be.statName as Fn, statName as Fn],
  formatStat: [be.formatStat as Fn, formatStat as Fn],
  tagOf: [be.tagOf as Fn, tagOf as Fn],
  validateAccelerator: [beAccel as Fn, validateAccelerator as Fn]
}

for (const [name, [backend, renderer]] of Object.entries(copies))
  test(`shared fixture: ${name} agrees on both sides`, () => {
    for (const c of fx[name]) {
      assert.deepEqual(backend(...(c.args as never[])) ?? null, c.out)
      assert.deepEqual(renderer(...(c.args as never[])) ?? null, c.out)
    }
  })

test('shared fixture: localDay agrees on both sides across midnight and time zones', () => {
  const tz = process.env.TZ
  try {
    for (const c of fx.localDay) {
      process.env.TZ = c.tz
      const d = new Date(c.args[0] as string)
      assert.equal(beDay(d), c.out)
      assert.equal(localDay(d), c.out)
    }
  } finally {
    if (tz === undefined) delete process.env.TZ
    else process.env.TZ = tz
  }
})
