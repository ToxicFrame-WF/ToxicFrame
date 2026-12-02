import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'fs'
import type { Platform } from '../src/backend/platform/platform.ts'
import { tmpdir } from 'os'
import { join } from 'path'
import { registerHooks } from 'module'

const dir = mkdtempSync(join(tmpdir(), 'arbi-'))
// src/backend imports siblings without '.ts', which plain node cannot resolve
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
setPlatform({
  dataPath: (...p: string[]) => join(dir, ...p),
  readText: async (p: string) => {
    try {
      return readFileSync(p, 'utf8')
    } catch {
      return null
    }
  },
  writeTextAtomic: async (p: string, text: string) => writeFileSync(p, text),
  emit: () => {}
} as unknown as Platform)
const { arbiAbandon, arbiLine, arbiReplay, arbiReset, getArbiRuns, getArbiState, arbiSaved } =
  await import('../src/backend/arbiTracker.ts')
const runs = async (): Promise<Awaited<ReturnType<typeof getArbiRuns>>> => (
  await arbiSaved(),
  getArbiRuns()
)

const run = (lines: string[]): void => lines.forEach(arbiLine)
const RUN = [
  '35.476 Script [Info]: ThemedSquadOverlay.lua: Cached mission name=Draco (Ceres) - Arbitration (SolNode146)',
  '43.866 Sys [Info]: Client loaded {"name":"SolNode146_EliteAlert"} with MissionInfo:',
  '43.926 Sys [Info]: SyncAutoPopulatedConsumables for mission MT_SURVIVAL with location SolNode146',
  '50.000 Sys [Info]: CorpusEliteShieldDroneAvatar12 spawned',
  '51.000 Sys [Info]: CorpusEliteShieldDroneAvatar12 died',
  '52.000 Sys [Info]: CorpusEliteShieldDroneAvatar13 spawned',
  '400.000 Script [Info]: SurvivalMission.lua: Survival: Gave reward tier 1 at 300',
  '700.000 Sys [Info]: MISSION_SCORE SolNode146 1',
  '720.000 Sys [Info]: ExitState: Loading'
]

test('a full run is saved once with drones counted by id', async () => {
  run(RUN)
  const [r, ...rest] = await runs()
  assert.equal(rest.length, 0) // the loading screen after the end does not save a second run
  assert.equal(r.name, 'Draco (Ceres)')
  assert.equal(r.mode, 'MT_SURVIVAL')
  assert.equal(r.drones, 2)
  assert.equal(r.rotations, 1)
  assert.equal(r.completed, true)
  assert.equal(r.durationSec, 656)
  assert.equal(r.vitus, 1.12)
  assert.equal(getArbiState().phase, 'done')
})

test('a new load mid-run saves the old run as unfinished', async () => {
  run(RUN.slice(0, 3))
  run(RUN.slice(1, 2))
  assert.equal((await runs())[0].completed, false)
  assert.equal(getArbiState().phase, 'recording')
})

test('a host run survives its own loading screen into the mission', async () => {
  run([
    '1118.125 Script [Info]: ThemedSquadOverlay.lua: Host loading {"name":"SolNode64_EliteAlert"} with MissionInfo: ',
    '1121.438 Sys [Info]: ExitState: Loading',
    '1121.759 Sys [Info]: SyncAutoPopulatedConsumables for mission MT_TERRITORY with location SolNode64'
  ])
  const st = getArbiState()
  assert.equal(st.phase, 'recording')
  assert.equal(st.run?.role, 'host')
  assert.equal(st.run?.mode, 'MT_TERRITORY')
  arbiLine('1378.656 Script [Info]: TerritoryMission.lua: Players won - rewarding items')
  assert.equal(getArbiState().run?.rotations, 1)
})

test('a replayed log resumes the open run without saving finished ones', async () => {
  const before = (await runs()).length
  const first = RUN.join('\n')
  arbiReplay(`${first}\n${RUN.slice(0, 4).join('\n')}\n60.000 Sys [Info]: tick\n`)
  assert.equal((await runs()).length, before)
  const st = getArbiState()
  assert.equal(st.phase, 'recording')
  assert.equal(st.run?.drones, 1)
  assert.ok(Math.abs(Date.now() - st.run!.startedAt - 16134) < 1000) // 60.000 - 43.866 s ago
})

test('a broken runs file is never overwritten', async () => {
  const f = join(dir, 'arbiRuns.json')
  writeFileSync(f, '{broken')
  run(RUN.slice(7))
  assert.equal(readFileSync(f, 'utf8'), '{broken')
})

test('a replayed open run is closed unsaved when the game is gone', async () => {
  const before = (await runs()).length
  const id = arbiReplay(`${RUN.slice(0, 4).join('\n')}\n60.000 Sys [Info]: tick\n`)
  assert.ok(id)
  arbiAbandon('other') // a different run is left alone
  assert.equal(getArbiState().phase, 'recording')
  arbiAbandon(id)
  assert.equal(getArbiState().phase, 'done')
  assert.equal(getArbiState().run?.completed, false)
  assert.equal((await runs()).length, before)
})

test('a new log file resets the tracker', async () => {
  run(RUN.slice(0, 3))
  arbiReset()
  assert.equal(getArbiState().phase, 'idle')
})

test('the saved history keeps only the newest 500 runs', async () => {
  writeFileSync(
    join(dir, 'arbiRuns.json'),
    JSON.stringify(Array.from({ length: 600 }, (_, i) => ({ id: `old${i}` })))
  )
  run(RUN)
  const saved = await runs()
  assert.equal(saved.length, 500)
  assert.equal(saved[0].node, 'SolNode146')
})
