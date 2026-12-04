import { platform, readJson, writeJsonAtomic } from './platform/platform'
import { cachedLoad } from './cachedLoad'
import {
  buildWikiData,
  FRAME_MODULES,
  MODS_MODULES,
  WEAPON_MODULES,
  type WikiData
} from './wikiLuaParse'

// Wiki-only fields (mod card pictures, polarities, page links) read from the wiki's Lua data
// modules, built into one small WikiData and cached for a week.
const MAX_AGE = 7 * 24 * 60 * 60 * 1000
const BACKOFF = 10 * 60 * 1000
const MIN_MODS = 500 // fewer mods means a page failed to load or changed shape: keep the old copy
// -4: mods keep name, tradable, rarity, polarity, drain, rank, text and type (catalog gap filling)
const file = (): string => platform().dataPath('wiki-data-4.json')
const empty: WikiData = { mods: {}, frames: {}, weapons: {} }

// Module name as used by buildWikiData → wiki page
const page = (n: string): string =>
  n.startsWith('Weapons/') ? `Weapons/data/${n.slice(8)}` : `${n}/data`

async function download(): Promise<WikiData> {
  const modules: Record<string, string> = {}
  for (const n of [...MODS_MODULES, ...FRAME_MODULES, ...WEAPON_MODULES]) {
    const res = await platform().fetch(`https://wiki.warframe.com/w/Module:${page(n)}?action=raw`, {
      headers: { 'User-Agent': 'ToxicFrame/0.1' }
    })
    if (!res.ok) throw new Error(`wiki module ${n} returned ${res.status}`)
    modules[n] = await res.text()
  }
  const data = buildWikiData(modules)
  if (Object.keys(data.mods).length < MIN_MODS) throw new Error('wiki data has too few mods')
  return data
}

const listeners: Array<() => void> = []
export function onWikiDataUpdated(fn: () => void): void {
  listeners.push(fn)
}

let mem: WikiData | null = null
let peeked = false
const load = cachedLoad<WikiData>({
  download,
  readSaved: async () => {
    try {
      return await readJson<{ at: number; data: WikiData }>(file())
    } catch {
      return null // unreadable: download again
    }
  },
  save: (s) => writeJsonAtomic(file(), s),
  empty,
  maxAge: MAX_AGE,
  backoff: BACKOFF
})

export async function loadWikiData(): Promise<WikiData> {
  const data = await load()
  if (data !== empty && data !== mem) {
    const notify = mem !== null || peeked // peek() callers got null before the first load
    mem = data
    if (notify) listeners.forEach((f) => f())
  }
  return data
}

// Sync read of what is in memory (null until the first load finished). Starts a background
// load (a no-op while the saved copy is fresh).
export function peekWikiData(): WikiData | null {
  peeked = true
  void loadWikiData()
  return mem
}
