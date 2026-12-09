import { platform, readJson, writeJsonAtomic } from './platform/platform'
import { cachedLoad, type Saved } from './cachedLoad'
import { parseDropTables, type Drop, type DropTables } from './dropTablesParse'

// DE's official drop tables page, parsed once and kept for a week. One shared copy for every
// feature that needs "where does this drop".
const PAGE = 'https://www.warframe.com/droptables'
const MAX_AGE = 7 * 24 * 60 * 60 * 1000
const MIN_ITEMS = 1000 // a page that parses into less is broken, keep the old copy
const file = (): string => platform().dataPath('drop-tables-1.json')
const EMPTY: DropTables = { items: {}, relics: {} }

async function download(): Promise<DropTables> {
  const res = await platform().fetch(PAGE, { headers: { 'User-Agent': 'ToxicFrame/0.1' } })
  if (!res.ok) throw new Error(`drop tables returned ${res.status}`)
  const data = parseDropTables(await res.text())
  if (Object.keys(data.items).length < MIN_ITEMS)
    throw new Error('drop tables page parsed too small')
  return data
}

const cache = cachedLoad<DropTables>({
  download,
  readSaved: async () => {
    try {
      return await readJson<Saved<DropTables>>(file())
    } catch {
      return null // unreadable: download again
    }
  },
  save: (s) => writeJsonAtomic(file(), s),
  empty: EMPTY,
  maxAge: MAX_AGE
})

export const onDropTablesUpdated = cache.onUpdated
export const loadDropTables = cache.load
export const peekDropTables = cache.peek

export function dropsFor(name: string): Drop[] {
  const items = peekDropTables()?.items
  const k = name.toLowerCase()
  return items && Object.hasOwn(items, k) ? items[k] : []
}
