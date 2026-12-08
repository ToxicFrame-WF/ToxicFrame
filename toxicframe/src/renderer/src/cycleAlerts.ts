// World-cycle reminders: which cycles/states exist and the pure "notify now?" decision.
export type CycleKey = 'cetus' | 'vallis' | 'cambion' | 'zariman' | 'duviri'

// Order matters: the state after the last one wraps to the first.
export const CYCLES: { key: CycleKey; label: string; where: string; states: string[] }[] = [
  { key: 'cetus', label: 'Cetus', where: 'Earth · Plains of Eidolon', states: ['day', 'night'] },
  { key: 'vallis', label: 'Orb Vallis', where: 'Venus · Orb Vallis', states: ['warm', 'cold'] },
  {
    key: 'cambion',
    label: 'Cambion Drift',
    where: 'Deimos · Cambion Drift',
    states: ['fass', 'vome']
  },
  { key: 'zariman', label: 'Zariman', where: 'Zariman Ten Zero', states: ['corpus', 'grineer'] },
  {
    key: 'duviri',
    label: 'Duviri',
    where: 'Duviri',
    states: ['sorrow', 'fear', 'joy', 'anger', 'envy']
  }
]

// Each state's colour: text on the Timers cards, and the picked reminder chip (full class
// strings, so Tailwind sees them). Grineer red and Corpus blue are the factions' colours.
export const STATE_COLOR: Record<string, string> = {
  day: 'text-amber-300',
  night: 'text-sky-300',
  warm: 'text-orange-300',
  cold: 'text-sky-300',
  fass: 'text-orange-300',
  vome: 'text-violet-300',
  corpus: 'text-sky-300',
  grineer: 'text-red-300',
  sorrow: 'text-blue-300',
  fear: 'text-violet-300',
  joy: 'text-yellow-300',
  anger: 'text-red-300',
  envy: 'text-green-300'
}
export const STATE_CHIP: Record<string, string> = {
  day: '!border-amber-300 bg-amber-300/20 text-amber-200',
  night: '!border-sky-300 bg-sky-300/20 text-sky-200',
  warm: '!border-orange-300 bg-orange-300/20 text-orange-200',
  cold: '!border-sky-300 bg-sky-300/20 text-sky-200',
  fass: '!border-orange-300 bg-orange-300/20 text-orange-200',
  vome: '!border-violet-300 bg-violet-300/20 text-violet-200',
  corpus: '!border-sky-300 bg-sky-300/20 text-sky-200',
  grineer: '!border-red-300 bg-red-300/20 text-red-200',
  sorrow: '!border-blue-300 bg-blue-300/20 text-blue-200',
  fear: '!border-violet-300 bg-violet-300/20 text-violet-200',
  joy: '!border-yellow-300 bg-yellow-300/20 text-yellow-200',
  anger: '!border-red-300 bg-red-300/20 text-red-200',
  envy: '!border-green-300 bg-green-300/20 text-green-200'
}

export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

// The state that starts when `cur` ends (undefined if the state is unknown).
export function nextState(states: string[], cur: string): string | undefined {
  const i = states.indexOf(cur.toLowerCase())
  return i < 0 ? undefined : states[(i + 1) % states.length]
}

// True when the picked state is the next one and starts within `minutes` (and is still ahead).
export function shouldNotify(
  states: string[],
  cur: { state: string; expiry: string },
  pick: string,
  minutes: number,
  now: number
): boolean {
  const start = Date.parse(cur.expiry)
  if (!Number.isFinite(start) || nextState(states, cur.state) !== pick) return false
  return start > now && start - now <= minutes * 60_000
}
