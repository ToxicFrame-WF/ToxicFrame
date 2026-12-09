import { platform } from './platform/platform'
import { loadNames } from './worldState'
import { NO_NAMES, type Names } from './worldMath'
import { cachedLoad } from './cachedLoad'

export interface ArbitrationSlot {
  id: string
  name: string // "Ur (Uranus)"
  type: string // "Defense"
  enemy: string // "Corpus"
  tier?: string // community grade S/A/B/C/D/F, missing when unrated
  start: number // unix seconds
  end: number
}
export interface ArbitrationInfo {
  current?: ArbitrationSlot
  upcoming: ArbitrationSlot[]
}

const SLOT_SECONDS = 3600
type NodeTable = Names['nodes']

// A downloaded text file kept as it came (name and shape unchanged); its file time is its age.
// The ?t=<day> on each fetch dodges a stale CDN copy (browse.wf once served two versions of one URL).
function textSource<T>(
  fileName: string,
  url: string,
  ua: string,
  parse: (text: string) => T,
  isEmpty: (v: T) => boolean,
  empty: T
): () => Promise<T> {
  const cache = cachedLoad<string>({
    download: async () => {
      const res = await platform().fetch(`${url}?t=${Math.floor(Date.now() / 864e5)}`, {
        headers: { 'User-Agent': ua }
      })
      if (!res.ok) throw new Error(`${fileName} returned ${res.status}`)
      const text = await res.text()
      if (isEmpty(parse(text))) throw new Error(`${fileName} held nothing usable`)
      return text
    },
    readSaved: async () => {
      try {
        const file = platform().dataPath(fileName)
        const at = await platform().modifiedAt(file)
        const text = await platform().readText(file)
        return at === null || text === null || isEmpty(parse(text)) ? null : { at, data: text }
      } catch {
        return null
      }
    },
    save: (s) => platform().writeTextAtomic(platform().dataPath(fileName), s.data),
    empty: '',
    maxAge: 24 * 60 * 60 * 1000
  })
  let memo: { text: string; value: T } | null = null
  return async () => {
    const text = await cache.load()
    if (memo?.text !== text) memo = { text, value: text ? parse(text) : empty }
    return memo.value
  }
}

// Community tier list (credit: the Arbitration Goons, via browse.wf).
function parseTiers(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  // lines look like:  SolNode450: "S",
  for (const m of text.matchAll(/^\s*([A-Za-z]+Node\d+)\s*:\s*"([SABCDF])"/gm)) out[m[1]] = m[2]
  return out
}
export const loadTiers = textSource(
  'arby-tiers.js',
  'https://browse.wf/supplemental-data/arbyTiers.js',
  'ToxicFrame/0.1 (Warframe companion app)',
  parseTiers,
  (v) => !Object.keys(v).length,
  {}
)

// The hour-by-hour arbitration schedule from browse.wf (credit: https://browse.wf).
// Every line is "<unix time>,<node id>", one per hour.
function parse(text: string): [number, string][] {
  const out: [number, string][] = []
  for (const line of text.split('\n')) {
    const [t, id] = line.trim().split(',')
    const ts = Number(t)
    if (ts && id) out.push([ts, id])
  }
  return out
}
export const loadSchedule = textSource(
  'arbys.txt',
  'https://browse.wf/arbys.txt',
  'ToxicFrame/0.1 (personal hobby tracker)',
  parse,
  (v) => !v.length,
  []
)

// Node ids -> readable names, mission type and faction: the same browse.wf table world state uses.
const loadNodes = async (): Promise<NodeTable> => (await loadNames().catch(() => NO_NAMES)).nodes

export async function getArbitrations(): Promise<ArbitrationInfo> {
  const sched = await loadSchedule()
  if (!sched.length) return { upcoming: [] }
  const names = await loadNodes()
  const grades = await loadTiers()
  const nowSec = Math.floor(Date.now() / 1000)

  // first slot that has not ended yet
  const i = sched.findIndex(([t]) => t + SLOT_SECONDS > nowSec)
  if (i === -1) return { upcoming: [] }

  const slots: ArbitrationSlot[] = sched.slice(i, i + 6).map(([t, id]) => {
    const n = names[id]
    return {
      id,
      name: n?.value ?? id,
      type: n?.type ?? '',
      enemy: n?.enemy ?? '',
      tier: grades[id],
      start: t,
      end: t + SLOT_SECONDS
    }
  })
  const current = slots[0].start <= nowSec ? slots[0] : undefined
  return { current, upcoming: current ? slots.slice(1) : slots }
}

// Every slot from the current hour to a week ahead (for the Schedule page). The first entry may be
// the slot that is running right now.
export async function getArbitrationForecast(days = 8): Promise<ArbitrationSlot[]> {
  const sched = await loadSchedule()
  if (!sched.length) return []
  const names = await loadNodes()
  const grades = await loadTiers()
  const nowSec = Math.floor(Date.now() / 1000)
  const limit = nowSec + days * 86400
  return sched
    .filter(([t]) => t + SLOT_SECONDS > nowSec && t < limit)
    .map(([t, id]) => {
      const n = names[id]
      return {
        id,
        name: n?.value ?? id,
        type: n?.type ?? '',
        enemy: n?.enemy ?? '',
        tier: grades[id],
        start: t,
        end: t + SLOT_SECONDS
      }
    })
}
