import { platform } from './platform/platform'
import type { Listing } from './rivenSearch'
import { addSnap, type Snap } from './rivenSnap'

// Own riven price history: warframe.market has none, so each searched / sniped weapon's listings are
// snapshotted here (at most once per 6 h per weapon) and the Finder's Price trends tab reads them.
// One file per weapon in the data folder's riven-history. Bounded: snapshots older than a year go, those
// older than 30 days thin out to one per day, and a snapshot keeps the 150 cheapest listings.
// shortcut: the cheapest 150 only, so averages describe the cheap end of the market.
const fileOf = (slug: string): string | null =>
  /^[a-z0-9_]+$/.test(slug) ? platform().dataPath('riven-history', `${slug}.json`) : null

// throws when the file is there but unreadable or broken, so a new snapshot never writes over it
async function readSnaps(f: string): Promise<Snap[]> {
  const text = await platform().readText(f)
  if (text === null) return []
  const s = JSON.parse(text)
  if (!Array.isArray(s)) throw new Error(`${f} is not a list`)
  return s
}
export async function getRivenHistory(slug: string): Promise<Snap[]> {
  const f = fileOf(slug)
  if (!f) return []
  try {
    return await readSnaps(f)
  } catch {
    return []
  }
}

export async function recordRivenSnapshot(slug: string, list: Listing[]): Promise<void> {
  try {
    const f = fileOf(slug)
    const next = f && addSnap(await readSnaps(f), list, Date.now())
    if (!f || !next) return
    await platform().writeTextAtomic(f, JSON.stringify(next))
  } catch (e) {
    console.warn('riven history not saved:', e)
  }
}
