import test from 'node:test'
import assert from 'node:assert/strict'
import { buildModStats, parseIndex } from '../src/backend/modStatsParse.ts'

test('parseIndex maps file names to manifest paths', () => {
  const idx = parseIndex(
    'ExportUpgrades_en.json!00_abc\r\nExportRelicArcane_en.json!00_d-e+f\nExportManifest.json!00_x\n\n'
  )
  assert.deepEqual(idx, {
    ExportUpgrades: 'ExportUpgrades_en.json!00_abc',
    ExportRelicArcane: 'ExportRelicArcane_en.json!00_d-e+f',
    ExportManifest: 'ExportManifest.json!00_x' // the picture list
  })
})

test('buildModStats keeps stats per rank, cleans control characters, merges arcanes', () => {
  const up =
    '{"ExportUpgrades":[' +
    '{"uniqueName":"/Lotus/StoreItems/Mods/A","levelStats":[{"stats":["+10% X"]},{"stats":["+20% X\n+5% Y"]}]},' +
    '{"uniqueName":"/Lotus/Mods/B","levelStats":[{}]},' +
    '{"uniqueName":"/Lotus/Mods/NoStats"}]}'
  const ar =
    '{"ExportRelicArcane":[{"uniqueName":"/Lotus/Arcane/Z","levelStats":[{"stats":["s"]}]}]}'
  const out = buildModStats(up, ar)
  assert.deepEqual(out['/Lotus/Mods/A'], [['+10% X'], ['+20% X +5% Y']])
  assert.deepEqual(out['/Lotus/Mods/B'], [[]])
  assert.equal('/Lotus/Mods/NoStats' in out, false)
  assert.deepEqual(out['/Lotus/Arcane/Z'], [['s']])
})
