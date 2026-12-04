import { wfmFetch } from './wfm'
import { platform, readJson, writeJsonAtomic } from './platform/platform'

export interface ItemMetaEntry {
  id: string // warframe.market item id (orders refer to items by this)
  gameRef?: string // the game unique name
  name: string
  tags: string[]
  icon?: string // full image URL
  ducats: number
}
export type ItemMeta = Record<string, ItemMetaEntry>

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const CACHE_VERSION = 5 // bump when the saved shape or icon choice changes
const ASSETS = 'https://warframe.market/static/assets/'
let meta: ItemMeta | null = null
let peeked: ItemMeta | null | undefined
let loading: Promise<ItemMeta> | null = null
let peekReading: Promise<void> | null = null
const file = (): string => platform().dataPath('item-meta.json')

// One request to warframe.market for every tradable item's icon and ducat value,
// cached on disk for a week.
// every caller waits for the same download
export function getItemMeta(): Promise<ItemMeta> {
  if (meta) return Promise.resolve(meta)
  return (loading ??= loadItemMeta().finally(() => (loading = null)))
}

async function loadItemMeta(): Promise<ItemMeta> {
  let stale: ItemMeta | undefined
  try {
    const saved = await readJson<{ v?: number; at: number; meta: ItemMeta }>(file())
    if (saved && saved.v === CACHE_VERSION) {
      if (Date.now() - saved.at < MAX_AGE_MS) return (meta = saved.meta)
      stale = saved.meta
    }
  } catch {
    // no usable cache
  }

  try {
    const res = await wfmFetch('https://api.warframe.market/v2/items', {
      headers: {
        Language: 'en',
        Accept: 'application/json'
      }
    })
    if (!res.ok) throw new Error(`items request returned ${res.status}`)
    const json = (await res.json()) as {
      data?: {
        id: string
        slug: string
        gameRef?: string
        tags?: string[]
        ducats?: number
        i18n?: { en?: { name?: string; icon?: string; thumb?: string; subIcon?: string } }
      }[]
    }
    const result: ItemMeta = {}
    let withIcon = 0
    for (const it of json.data ?? []) {
      // parts (barrels, chassis...) carry the whole item's picture as icon; subIcon is the part itself
      const path = it.i18n?.en?.subIcon ?? it.i18n?.en?.thumb ?? it.i18n?.en?.icon
      if (path) withIcon++
      result[it.slug] = {
        id: it.id,
        gameRef: it.gameRef,
        name: it.i18n?.en?.name ?? it.slug,
        tags: it.tags ?? [],
        icon: path ? ASSETS + path : undefined,
        ducats: it.ducats ?? 0
      }
    }
    console.log(`Item meta: ${Object.keys(result).length} items, ${withIcon} with icons`)
    meta = result
    try {
      await writeJsonAtomic(file(), { v: CACHE_VERSION, at: Date.now(), meta })
    } catch (e) {
      console.error('Could not save item meta cache:', e)
    }
    return meta
  } catch (e) {
    console.error('Could not load item meta:', e)
    return stale ?? {} // not kept in `meta`, so the next call tries the download again
  }
}

// Resolves once the saved file (any age) is in memory, so peekItemMeta has it. Never throws.
export function loadSavedItemMeta(): Promise<void> {
  if (meta || peeked) return Promise.resolve()
  return (peekReading ??= readJson<{ v?: number; meta: ItemMeta }>(file())
    .then((saved) => {
      if (saved?.v === CACHE_VERSION) peeked = saved.meta
    })
    .catch(() => undefined)
    .finally(() => (peekReading = null)))
}

// The item meta without waiting: what is loaded, else the saved file (any age); null when neither.
export function peekItemMeta(): ItemMeta | null {
  if (meta) return meta
  if (peeked) return peeked
  void loadSavedItemMeta() // null until the saved file is in memory (callers retry later)
  return null
}
