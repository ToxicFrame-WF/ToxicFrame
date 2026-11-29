// Follows one Arbitration run from EE.log events, feeds the Live tab and saves a summary.
import { BrowserWindow, app } from 'electron'
import { join } from 'path'
import { readFileSync, renameSync, writeFileSync } from 'fs'
import { getPrefs } from './appPrefs'
import { arbiEventFromLine, type ArbiEvent } from './arbiParse'
import type { ArbiRun, ArbiState } from '../preload/index.d'

// wiki.warframe.com "Arbitration Shield Drone": 1x Vitus Essence at 6%; "Vitus Essence": 1 more is
// guaranteed per completed rotation. Rotations are 5 minutes in Survival.
const DRONE_VE = 0.06
export const ROTATION_SEC = 300
const expectedVitus = (r: { drones: number; rotations: number | null }): number =>
  (r.rotations ?? 0) + r.drones * DRONE_VE

let state: ArbiState = { phase: 'idle', run: null }
let startSec = 0
let drones = new Set<string>()
let pending: { node: string; name: string } | null = null
// set while replaying an old log at launch: no saving or auto-open, wall times from log seconds
let replayEnd: number | null = null
const wallAt = (t: number): number =>
  replayEnd === null ? Date.now() : Date.now() - (replayEnd - t) * 1000

const MAX_RUNS = 500 // the newest ones; older history is dropped
const runsFile = (): string => join(app.getPath('userData'), 'arbiRuns.json')
// throws when the file is there but unreadable or broken, so saveRun never writes over it
function readRuns(): ArbiRun[] {
  let text: string
  try {
    text = readFileSync(runsFile(), 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw e
  }
  const runs = JSON.parse(text)
  if (!Array.isArray(runs)) throw new Error('arbiRuns.json is not a list')
  return runs
}
export function getArbiRuns(): ArbiRun[] {
  try {
    return readRuns()
  } catch {
    return []
  }
}
function saveRun(r: ArbiRun): void {
  try {
    writeFileSync(runsFile() + '.tmp', JSON.stringify([r, ...readRuns()].slice(0, MAX_RUNS)))
    renameSync(runsFile() + '.tmp', runsFile())
  } catch (e) {
    console.warn('arbitration run not saved:', e) // the old history stays as it was
  }
}

export const getArbiState = (): ArbiState => state

function push(): void {
  for (const w of BrowserWindow.getAllWindows()) {
    w.webContents.send('arbi:state', state)
    w.webContents.send('arbi:runs')
  }
}

function finish(completed: boolean, endSec: number): void {
  const run = state.run
  if (!run) return
  const done: ArbiRun = { ...run, completed, durationSec: Math.round(endSec - startSec) }
  done.vitus = expectedVitus(done)
  if (replayEnd === null) saveRun(done)
  // the summary stays on the Live tab until the next run starts
  state = { phase: 'done', run: done }
  push()
}

export function onArbiEvent(e: ArbiEvent): void {
  const run = state.run
  if (e.type === 'selected') pending = { node: e.node, name: e.name }
  else if (e.type === 'loaded') {
    // a new load replaces whatever was showing, even an unfinished run
    if (state.phase === 'recording') finish(false, e.t)
    startSec = e.t
    drones = new Set()
    const name = pending?.node === e.node ? pending.name : e.node
    state = {
      phase: 'recording',
      run: {
        id: `${Date.now()}`,
        node: e.node,
        name,
        mode: '',
        role: e.role,
        startedAt: wallAt(e.t),
        durationSec: 0,
        // shortcut: only Survival and Interception rotations are visible in the log; others stay unknown
        rotations: null,
        drones: 0,
        droneTimes: [],
        rotationTimes: [],
        completed: false,
        vitus: 0
      }
    }
    if (replayEnd === null && getPrefs().autoOpenArbi)
      for (const w of BrowserWindow.getAllWindows()) w.webContents.send('arbi:show')
    push()
  } else if (state.phase !== 'recording' || !run) return
  else if (e.type === 'mode') {
    run.mode = e.mode
    if (e.mode === 'MT_SURVIVAL' || e.mode === 'MT_TERRITORY') run.rotations = 0
    push()
  } else if (e.type === 'rotation') {
    run.rotations = e.count
    run.lastRotationAt = wallAt(e.t)
    run.rotationTimes = [...(run.rotationTimes ?? []), run.lastRotationAt]
    push()
  } else if (e.type === 'round') {
    run.rotations = (run.rotations ?? 0) + 1
    run.lastRotationAt = wallAt(e.t)
    run.rotationTimes = [...(run.rotationTimes ?? []), run.lastRotationAt]
    push()
  } else if (e.type === 'drone') {
    if (drones.has(e.id)) return
    drones.add(e.id)
    run.drones = drones.size
    run.droneTimes = [...(run.droneTimes ?? []), wallAt(e.t)]
    push()
  } else if (e.type === 'ended') finish(true, e.t)
  // a host logs its own loading screen into the mission after "Host loading"; the mode comes after it
  else if (e.type === 'loading' && run.mode) finish(false, e.t)
}

// from the log watcher, once per line
export function arbiLine(line: string): void {
  const e = arbiEventFromLine(line)
  if (e) onArbiEvent(e)
}

// at launch: picks up a run already in progress from the log so far, without re-saving old runs
// Returns the id of the run still open at the end of the log, so the caller can drop it when the game is gone.
export function arbiReplay(text: string): string | null {
  const lines = text.split('\n')
  const last = [...lines].reverse().find((l) => /^!?\d+\.\d+ /.test(l))
  replayEnd = last ? parseFloat(last.replace(/^!/, '')) : 0
  try {
    lines.forEach(arbiLine)
  } finally {
    replayEnd = null
  }
  return state.phase === 'recording' ? (state.run?.id ?? null) : null
}

// the game is not running (crash, closed): the run left open by the replay can never end
export function arbiAbandon(id: string | null): void {
  if (!id || state.phase !== 'recording' || state.run?.id !== id) return
  replayEnd = 0 // not saved, like any replayed run
  try {
    finish(false, startSec)
  } finally {
    replayEnd = null
  }
}

// a new log file: nothing from the old one can continue
export function arbiReset(): void {
  state = { phase: 'idle', run: null }
  drones = new Set()
  pending = null
  push()
}
