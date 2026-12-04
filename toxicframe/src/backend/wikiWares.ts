import { platform, readJson, writeJsonAtomic } from './platform/platform'
import { cachedLoad } from './cachedLoad'
import { WIKI_WARES } from './syndicateWares'
import {
  mergeWares,
  noteLabel,
  parseWares,
  VENDOR_CURRENCY,
  VENDOR_PAGES,
  wikiWaresDue,
  type LabelState,
  type Ware
} from './wikiWaresParse'

// Vendor wares from the wiki's SynOfferBox lists, merged over the hand copy in syndicateWares.ts
// (per vendor: the parsed list, else the hand copy). Weekly, daily for 5 days after a game update.
const BACKOFF = 10 * 60 * 1000
const file = (): string => platform().dataPath('wiki-wares-1.json')
const labelFile = (): string => platform().dataPath('wiki-wares-label.json')
type Parsed = Record<string, Ware[]>
let prev: Parsed = {} // last good parsed lists: a page that fails keeps its vendor's old list

let label: LabelState = { label: '', changedAt: 0 }
let labelLoaded: Promise<void> | null = null
const loadLabel = (): Promise<void> =>
  (labelLoaded ??= readJson<LabelState>(labelFile()).then(
    (l) => void (label = l ?? label),
    () => undefined // nothing saved yet
  ))

// Called with the DE world state's BuildLabel; a change makes the pages due again.
export async function noteBuildLabel(l: string | undefined): Promise<void> {
  await loadLabel()
  const next = noteLabel(label, l ?? '', Date.now())
  if (next === label) return
  label = next
  await writeJsonAtomic(labelFile(), label).catch((e) => console.error('Label not saved:', e))
}

async function download(): Promise<Parsed> {
  const out: Parsed = {}
  for (const [vendor, pages] of Object.entries(VENDOR_PAGES)) {
    try {
      const list: Ware[] = []
      for (const p of pages) {
        const res = await platform().fetch(`https://wiki.warframe.com/w/${p}?action=raw`, {
          headers: { 'User-Agent': 'ToxicFrame/0.1' }
        })
        if (!res.ok) throw new Error(`wiki page ${p} returned ${res.status}`)
        list.push(...parseWares(await res.text(), VENDOR_CURRENCY[vendor]))
      }
      out[vendor] = list
    } catch (e) {
      console.error(`Wares of ${vendor} not loaded, keeping the old list:`, e)
      if (prev[vendor]) out[vendor] = prev[vendor]
    }
  }
  return (prev = out)
}

const listeners: Array<() => void> = []
export function onWikiWaresUpdated(fn: () => void): void {
  listeners.push(fn)
}

let mem: Record<string, Ware[]> | null = null
const load = cachedLoad<Parsed>({
  download,
  readSaved: async () => {
    await loadLabel()
    try {
      const saved = await readJson<{ at: number; data: Parsed }>(file())
      if (saved) prev = saved.data
      return saved
    } catch {
      return null
    }
  },
  save: (s) => writeJsonAtomic(file(), s),
  empty: {},
  maxAge: 7 * 24 * 60 * 60 * 1000,
  isDue: (at, now) => wikiWaresDue(now, at, label.changedAt),
  backoff: BACKOFF
})

// What is in memory now: the hand copy until the first load finished. Starts a background load.
export function peekWikiWares(): Record<string, Ware[]> {
  void load().then((data) => {
    const merged = mergeWares(data, WIKI_WARES)
    const changed = JSON.stringify(mem ?? WIKI_WARES) !== JSON.stringify(merged)
    mem = merged
    if (changed) listeners.forEach((f) => f())
  })
  return mem ?? WIKI_WARES
}
