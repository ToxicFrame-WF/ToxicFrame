import { platform, readJson } from './platform/platform.ts'
import { localDay } from './localDay.ts'
import { applySnapshot, relicsTraded, type StatsHistory } from './statsMath.ts'
import { getTrades } from './tradeLog.ts'

// Saves one stats row per day each time the inventory refreshes, for the Stats page.
// Kept in memory after loadStatsHistory(); every change is written to disk in order (atomic).
const file = (): string => platform().dataPath('stats-history.json')
const AYA = '/Lotus/Types/Items/MiscItems/SchismKey'
const VITUS = '/Lotus/Types/Items/MiscItems/Elitium'
const STEEL_ESSENCE = '/Lotus/Types/Items/MiscItems/SteelEssence'
const KUVA = '/Lotus/Types/Items/MiscItems/Kuva'
const DUCATS = '/Lotus/Types/Items/MiscItems/PrimeBucks' // not PrimeTokens, which is another currency

let history: StatsHistory = { days: {} }
let loading: Promise<void> | null = null
let loadError: unknown = null // locked or unreadable file: an empty history would be saved over the real one
let queue: Promise<unknown> = Promise.resolve()

async function read(): Promise<void> {
  try {
    const h = await readJson<StatsHistory>(file()).catch((e) => {
      if (!(e instanceof SyntaxError)) throw e
      return undefined // broken JSON
    })
    if (h === null) history = { days: {} }
    else if (h && typeof h.days === 'object') history = h
    else {
      // a file that reads but is broken is kept as .bak before anything overwrites it
      const text = await platform().readText(file())
      if (text !== null) await platform().writeTextAtomic(`${file()}.bak-${Date.now()}`, text)
      history = { days: {} }
    }
    loadError = null
  } catch (e) {
    loadError = e
  }
}

// Reads the file once (index.ts awaits this at startup); a failed read is tried again on the next call.
export function loadStatsHistory(): Promise<void> {
  if (loadError) loading = null
  loading ??= read()
  return loading
}

export function getStatsHistory(): StatsHistory {
  if (loadError) throw loadError
  return history
}

// Runs fn on the current history, then writes the result; one at a time, after the load.
export function updateStatsHistory<R>(
  fn: (h: StatsHistory) => { history: StatsHistory; result: R }
): Promise<R> {
  const job = queue.then(async () => {
    await loadStatsHistory()
    if (loadError) throw loadError
    const out = fn(history)
    await platform().writeTextAtomic(file(), JSON.stringify(out.history))
    history = out.history
    return out.result
  })
  queue = job.catch(() => {})
  return job
}

export function saveStatsHistory(h: StatsHistory): Promise<void> {
  return updateStatsHistory(() => ({ history: h, result: undefined }))
}

export async function recordSnapshot(
  raw: Record<string, unknown>,
  relicTotal: number
): Promise<void> {
  const num = (v: unknown): number => (typeof v === 'number' ? v : 0)
  const misc = Array.isArray(raw.MiscItems)
    ? (raw.MiscItems as { ItemType?: string; ItemCount?: number }[])
    : []
  const count = (id: string): number => misc.find((m) => m.ItemType === id)?.ItemCount ?? 0
  try {
    await updateStatsHistory((h) => ({
      history: applySnapshot(
        h,
        localDay(),
        {
          platinum: num(raw.PremiumCredits),
          credits: num(raw.RegularCredits),
          ducats: count(DUCATS),
          endo: num(raw.FusionPoints),
          aya: count(AYA),
          vitus: count(VITUS),
          steelEssence: count(STEEL_ESSENCE),
          kuva: count(KUVA)
        },
        relicTotal,
        h.lastAt != null ? relicsTraded(getTrades(), h.lastAt) : 0
      ),
      result: undefined
    }))
  } catch {
    // not critical: the next refresh tries again
  }
}
