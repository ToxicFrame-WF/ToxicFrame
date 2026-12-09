import { wfmFetch } from './wfm'
import { platform, readJson, writeJsonAtomic } from './platform/platform'
import { cachedLoad } from './cachedLoad'

export interface ItemMetaEntry {
  id: string // warframe.market item id (orders refer to items by this)
  gameRef?: string // the game unique name
  name: string
  tags: string[]
  icon?: string // full image URL
  ducats: number
}
export type ItemMeta = Record<string, ItemMetaEntry>

const ASSETS = 'https://warframe.market/static/assets/'
const file = (): string => platform().dataPath('item-meta.json')

// One request to warframe.market for every tradable item's icon and ducat value,
// cached on disk for a week.
async function download(): Promise<ItemMeta> {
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
  return result
}

// The file keeps its old shape (data under `meta`), so a downgrade still reads it.
type File = { v?: number; at: number; meta: ItemMeta }
const cache = cachedLoad<ItemMeta>({
  download,
  readSaved: async () => {
    try {
      const f = await readJson<File>(file())
      return f && { at: f.at, data: f.meta, v: f.v }
    } catch {
      return null // no usable cache
    }
  },
  save: (s) => writeJsonAtomic(file(), { v: s.v, at: s.at, meta: s.data } satisfies File),
  empty: {},
  maxAge: 7 * 24 * 60 * 60 * 1000,
  version: 5 // bump when the saved shape or icon choice changes
})

export const getItemMeta = cache.load
// What is in memory, else null (starts a load); the saved file counts at any age.
export const peekItemMeta = cache.peek
export const onItemMetaUpdated = cache.onUpdated
