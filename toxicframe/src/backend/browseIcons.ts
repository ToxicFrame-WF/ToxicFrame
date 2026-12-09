import { plainLotusPath } from './lotusPath.ts'
import { cachedLoad } from './cachedLoad'
import { platform, readJson } from './platform/platform'
import { derived, readExport } from './browseExports'
import { isPlaceholderIcon } from './browseExportsCore'
import { peekWikiData } from './wikiData'
import { peekDeExport } from './deExport'
import { withFallback } from './pictureUrl'
import { dePicture } from './deExportParse'

// Item pictures from browse.wf (credit: https://browse.wf). Every item in the game's export files
// has an `icon` path; https://browse.wf + that path is the picture. One map game path -> icon path,
// built from the shared export files (see browseExports) and rebuilt when they change. Blueprints have no icon of their own and
// show what they build.
const BASE = 'https://browse.wf'
const FILES = [
  'ExportWarframes',
  'ExportWeapons',
  'ExportUpgrades',
  'ExportArcanes',
  'ExportRelics',
  'ExportResources',
  'ExportSentinels',
  'ExportCustoms',
  'ExportGear',
  'ExportKeys',
  'ExportFlavour',
  'ExportRailjackWeapons',
  'ExportDrones',
  'ExportBoosters',
  'ExportAbilities'
]
const MAP_FILE = 'browse-icons-2.json' // built by derived(): { key, data }
/* eslint-disable @typescript-eslint/no-explicit-any */
const file = (): string => platform().dataPath(MAP_FILE)
const HOUR = 60 * 60 * 1000
const enough = (m: Record<string, string> | undefined): boolean =>
  Object.keys(m ?? {}).length >= 1000 // a bad download: do not keep it

let savedRead!: () => void
const savedLoading = new Promise<void>((r) => (savedRead = r))
// The saved copy is derived()'s file ({ key, data }, no age), so it counts as due at once: the
// download is derived(), which rebuilds only when a shared export file changed.
const cache = cachedLoad<Record<string, string>>({
  download: async () => {
    const map = await derived(
      MAP_FILE,
      [...FILES, 'ExportRecipes'],
      async () => {
        const map: Record<string, string> = {}
        for (const f of FILES) {
          try {
            for (const [k, v] of Object.entries<any>(await readExport(f)))
              if (v && typeof v.icon === 'string') map[k] = v.icon
          } catch {
            // one missing file only costs its pictures
          }
        }
        try {
          // blueprints show what they build
          for (const [k, v] of Object.entries<any>(await readExport('ExportRecipes')))
            if (!map[k] && v?.resultType && map[v.resultType]) map[k] = map[v.resultType]
        } catch {
          // keep the rest
        }
        return map
      },
      enough
    )
    if (!enough(map)) throw new Error('picture map too small') // keep what is in memory
    return map
  },
  readSaved: async () => {
    try {
      const s = (await readJson<{ data: Record<string, string> }>(file()))?.data
      return s && Object.keys(s).length ? { at: 0, data: s } : null
    } catch {
      return null // unreadable: rebuilt by the download
    } finally {
      savedRead()
    }
  },
  save: () => {}, // derived() writes the file
  empty: {},
  maxAge: HOUR,
  isDue: (at, now) => at === 0 || now - at >= HOUR
})

let icons: Record<string, string> | null = null
const hooks: Array<() => void> = []
// callers that cached picture URLs register here to rebuild them once the real map arrives
export const onIconsUpdated = (fn: () => void): void => {
  hooks.push(fn)
}
cache.onUpdated(() => {
  icons = cache.peek()
  hooks.forEach((f) => f())
})
const current = (): Record<string, string> | null => (icons ??= cache.peek())

const plain = plainLotusPath

// Picture URL for a game path, or undefined when browse.wf has none (or the map is not loaded yet).
export function browseIcon(uniqueName?: string): string | undefined {
  if (!uniqueName) return undefined
  const icon = current()?.[plain(uniqueName)]
  return icon && !isPlaceholderIcon(icon) ? BASE + icon : undefined
}

// Picture URL for an item by game path: browse.wf, with DE's own picture riding along as its
// fallback (browse.wf's files lag behind the game, e.g. Prime sets; Pic tries it on a load error),
// else DE's/the wiki's alone, else undefined.
export function imageFor(uniqueName: string | undefined): string | undefined {
  const fb = fallbackImage(uniqueName)
  const url = browseIcon(uniqueName)
  return url ? withFallback(url, fb) : fb
}

// The picture to try when browse.wf's file fails to load (its map lists Haalvu, but the file 404s).
export function fallbackImage(uniqueName: string | undefined): string | undefined {
  if (!uniqueName) return undefined
  const p = plain(uniqueName)
  const w = peekWikiData()
  return dePicture(peekDeExport()?.pictures[p]) ?? w?.weapons[p]?.image ?? w?.frames[p]?.image
}

export const allBrowseIcons = (): Record<string, string> => {
  return current() ?? {}
}

// Resolves once the saved map is in memory (the refresh against the export files runs behind it).
export function loadBrowseIcons(): Promise<void> {
  void cache.load().catch(() => {})
  return savedLoading
}

export function refreshBrowseIcons(): Promise<void> {
  return cache
    .load()
    .then(() => {
      icons ??= cache.peek()
    })
    .catch((e) => console.error('Picture map not refreshed:', e))
}
