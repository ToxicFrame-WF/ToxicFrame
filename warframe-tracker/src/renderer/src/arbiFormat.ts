// Display helpers for the Arbitration pages (ArbiRun/ArbiState are global types in preload/index.d.ts).
import type { ArbiRun } from '../../preload/index.d'
const MODES: Record<string, string> = {
  MT_SURVIVAL: 'Survival',
  MT_DEFENSE: 'Defense',
  MT_EXTERMINATION: 'Exterminate',
  MT_INTEL: 'Spy',
  MT_TERRITORY: 'Interception',
  MT_EXCAVATE: 'Excavation',
  MT_ASSASSINATION: 'Assassination',
  MT_MOBILE_DEFENSE: 'Mobile Defense',
  MT_RESCUE: 'Rescue',
  MT_SABOTAGE: 'Sabotage',
  MT_CAPTURE: 'Capture',
  MT_ARTIFACT: 'Disruption',
  MT_CORRUPTION: 'Void Flood'
}
export const modeLabel = (m: string): string => (m ? (MODES[m] ?? m.replace(/^MT_/, '')) : '...')

export const mmss = (sec: number): string => {
  const s = Math.floor(sec)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export const RATE_WINDOW = 90 // seconds the spawn rate is averaged over
export const RATE_STEP = 30 // seconds between chart points: finer steps make the smoothed line wobble

// Spawns per minute over the run: drones in the last RATE_WINDOW seconds, every RATE_STEP.
export function spawnRate(times: number[], start: number, end: number): [number, number][] {
  const out: [number, number][] = []
  for (let t = start + RATE_STEP * 1000; t <= end; t += RATE_STEP * 1000) {
    const win = Math.min(RATE_WINDOW, (t - start) / 1000) // the start averages what it has
    const n = times.filter((d) => d > t - win * 1000 && d <= t).length
    out.push([(t - start) / 1000, (n / win) * 60])
  }
  return out
}

export type Usual = {
  where: string // "Umbriel (Uranus)", or the mode when this node has no saved runs yet
  runs: number
  dronesPerMin: number
  vitusPerHour: number
  curve: [number, number][] // average spawn rate at each point, from runs that kept drone times
}

// Your usual for a run: saved runs on the same node (else the same mode) in the same role, 5 min+.
export function usualFor(saved: ArbiRun[], cur: ArbiRun): Usual | null {
  const ok = saved.filter((r) => r.id !== cur.id && r.role === cur.role && r.durationSec >= 300)
  const same = ok.filter((r) => r.node === cur.node)
  const pick = same.length ? same : ok.filter((r) => cur.mode && r.mode === cur.mode)
  if (!pick.length) return null
  const minutes = pick.reduce((s, r) => s + r.durationSec, 0) / 60
  const curves = pick
    .filter((r) => r.droneTimes?.length)
    .map((r) => spawnRate(r.droneTimes!, r.startedAt, r.startedAt + r.durationSec * 1000))
  const curve: [number, number][] = []
  for (let i = 0; ; i++) {
    const at = curves.filter((c) => i < c.length)
    if (!at.length) break
    curve.push([at[0][i][0], at.reduce((s, c) => s + c[i][1], 0) / at.length])
  }
  return {
    where: same.length ? cur.name : modeLabel(cur.mode),
    runs: pick.length,
    dronesPerMin: pick.reduce((s, r) => s + r.drones, 0) / minutes,
    vitusPerHour: (pick.reduce((s, r) => s + expectedVitus(r, NO_BOOSTS).mean, 0) / minutes) * 60,
    curve
  }
}

// "+12%" / "−8%" against your usual, or null when there is nothing to compare
export function vsUsual(now: number, usual: number | undefined): string | null {
  if (!usual) return null
  const p = Math.round((now / usual - 1) * 100)
  return `${p > 0 ? '+' : p < 0 ? '−' : '±'}${Math.abs(p)}% vs your usual`
}

// Run history: search, filters and sort. Empty filter values mean "any".
export type RunFilter = {
  node: string
  mode: string
  outcome: '' | 'completed' | 'left'
  role: '' | 'host' | 'client'
  days: string // '' or a number of days back
}
export const NO_FILTER: RunFilter = { node: '', mode: '', outcome: '', role: '', days: '' }
export type RunSort = 'new' | 'old' | 'long' | 'drones' | 'vitus' | 'rate'
export const RUN_SORTS: { value: RunSort; label: string }[] = [
  { value: 'new', label: 'Newest first' },
  { value: 'old', label: 'Oldest first' },
  { value: 'long', label: 'Longest first' },
  { value: 'drones', label: 'Most drones' },
  { value: 'vitus', label: 'Most expected Vitus' },
  { value: 'rate', label: 'Highest Vitus per hour' }
]

export function pickRuns(
  runs: ArbiRun[],
  query: string,
  f: RunFilter,
  sort: RunSort,
  now: number,
  vitusOf: (r: ArbiRun) => number = (r) => expectedVitus(r, NO_BOOSTS).mean
): ArbiRun[] {
  const q = query.trim().toLowerCase()
  const since = f.days ? now - Number(f.days) * 86_400_000 : 0
  const key: Record<RunSort, (r: ArbiRun) => number> = {
    new: (r) => -r.startedAt,
    old: (r) => r.startedAt,
    long: (r) => -r.durationSec,
    drones: (r) => -r.drones,
    vitus: (r) => -vitusOf(r),
    rate: (r) => -(r.durationSec ? vitusOf(r) / r.durationSec : 0)
  }
  return runs
    .filter(
      (r) =>
        `${r.name} ${modeLabel(r.mode)} ${r.role}`.toLowerCase().includes(q) &&
        (!f.node || r.name === f.node) &&
        (!f.mode || r.mode === f.mode) &&
        (!f.outcome || r.completed === (f.outcome === 'completed')) &&
        (!f.role || r.role === f.role) &&
        r.startedAt >= since
    )
    .sort((a, b) => key[sort](a) - key[sort](b))
}

// ---- Expected Vitus Essence (wiki.warframe.com "Vitus Essence", "Arbitrations", boosters, Nov 2026)
// Rotation: 1 guaranteed + the table's 3x at 7% (A, B) or 10% (C); Arbitrations run A, A, B, C.
// Boosters only count in-mission pickups, so they change the drones' part, never the rotations'.
export type Boosts = { amount: boolean; chance: boolean; blessing: boolean; retriever: boolean }
export const NO_BOOSTS: Boosts = { amount: false, chance: false, blessing: false, retriever: false }
export const BOOSTS: { key: keyof Boosts; label: string; tip: string }[] = [
  { key: 'amount', label: 'Resource Booster', tip: 'Doubles the Vitus each drone drops' },
  { key: 'chance', label: 'Drop Chance Booster', tip: 'Doubles the drones’ 6% drop chance' },
  { key: 'blessing', label: 'Drop Chance Blessing', tip: 'Relay blessing: +25% drop chance' },
  {
    key: 'retriever',
    label: 'Resourceful Retriever',
    tip: 'Max-rank companion mod: 18% chance to double a pickup'
  }
]
const DRONE_CHANCE = 0.06

export function expectedVitus(
  r: { rotations: number | null; drones: number },
  b: Boosts
): { mean: number; lo: number; hi: number } {
  const rot = r.rotations ?? 0
  let table = 0
  for (let i = 0; i < rot; i++) table += 3 * (i % 4 === 3 ? 0.1 : 0.07)
  // shortcut: the wiki does not say how booster and blessing stack; added like the blessing
  // stacks with Steel Path (+100% +25%). Update if a source says otherwise.
  const p = Math.min(1, DRONE_CHANCE * (1 + (b.chance ? 1 : 0) + (b.blessing ? 0.25 : 0)))
  const amount = (b.amount ? 2 : 1) * (b.retriever ? 1.18 : 1)
  const mean = rot + table + r.drones * p * amount
  // the likely range: one standard deviation of the drone drops
  const spread = amount * Math.sqrt(r.drones * p * (1 - p))
  return { mean, lo: Math.max(rot, mean - spread), hi: mean + spread }
}
