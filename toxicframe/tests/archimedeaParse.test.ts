import { test } from 'node:test'
import assert from 'node:assert/strict'
import { archimedeaLine, NEW_ARCHIMEDEA_SCAN } from '../src/backend/archimedeaParse.ts'

// shortened lines from an Elite Temporal Archimedea run, joined as a client (owner, 2026-12-08)
const RUN = [
  '503.523 Net [Info]: Set squad mission: {"hubMission":"SolNode860_HexConquest","name":"1999Hub_HUB","conquestData":"{\\"Type\\":\\"CT_HEX\\"}","hexTier":1,"quest":""}',
  '526.452 Script [Info]: HexConquest.lua: HexConquest Mission begins',
  '830.995 Script [Info]: HexConquest.lua: Set Conquest CurrentMissionCount: 0',
  '1405.193 Script [Info]: HexConquest.lua: Set Conquest CurrentMissionCount: 1',
  '1839.881 Script [Info]: HexConquest.lua: Set Conquest CurrentMissionCount: 2',
  '1839.881 Script [Info]: HexConquest.lua: Over the last mission in the chain',
  '1839.881 Script [Info]: HexConquest.lua: Last mission on the chain, get out',
  '1854.592 Script [Info]: EndOfMatch.lua: ReturnedToShip'
]
const scan = (lines: string[]): unknown[] => {
  let s = NEW_ARCHIMEDEA_SCAN
  const out: unknown[] = []
  for (const l of lines) {
    const r = archimedeaLine(s, l)
    s = r.scan
    if (r.done) out.push(r.done)
  }
  return out
}

test('Temporal Archimedea: one finished run, Elite from hexTier', () => {
  assert.deepEqual(scan(RUN), [{ kind: 'temporal', elite: true }])
  assert.deepEqual(scan([RUN[0].replace('"hexTier":1', '"hexTier":0'), ...RUN.slice(1)]), [
    { kind: 'temporal', elite: false }
  ])
  // left after the first mission: no run
  assert.deepEqual(scan(RUN.slice(0, 3)), [])
})

// Elite Deep Archimedea, joined as a client (owner, 2026-12-08)
test('Deep Archimedea: LabConquest and labTier', () => {
  const deep = [
    '2595.657 Net [Info]: Set squad mission: {"hubMission":"SolNode722_LabConquest","name":"DeimosHub_HUB","conquestData":"{\\"Type\\":\\"CT_LAB\\"}","labTier":1,"quest":""}',
    '3307.740 Script [Info]: LabConquest.lua: Set Conquest CurrentMissionCount: 1',
    '3637.992 Script [Info]: LabConquest.lua: Over the last mission in the chain',
    '3637.992 Script [Info]: LabConquest.lua: Last mission on the chain, get out'
  ]
  assert.deepEqual(scan(deep), [{ kind: 'deep', elite: true }])
  assert.deepEqual(scan([...RUN, ...deep]), [
    { kind: 'temporal', elite: true },
    { kind: 'deep', elite: true }
  ])
})
