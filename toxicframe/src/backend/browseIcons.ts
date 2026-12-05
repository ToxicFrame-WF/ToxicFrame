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
const file = (): string => platform().dataPath(MAP_FILE)

let icons: Record<string, string> | null = null
let refreshing: Promise<void> | null = null
const updatedHooks: Array<() => void> = []
// callers that cached picture URLs register here to rebuild them once the real map arrives
export const onIconsUpdated = (fn: () => void): void => {
  updatedHooks.push(fn)
}

const plain = (path: string): string => path.replace(/^\/Lotus\/StoreItems\//, '/Lotus/')

// Picture URL for a game path, or undefined when browse.wf has none (or the map is not loaded yet).
export function browseIcon(uniqueName?: string): string | undefined {
  if (!uniqueName) return undefined
  if (!icons) loadSaved()
  const icon = icons?.[plain(uniqueName)]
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
  if (!icons) loadSaved()
  return icons ?? {}
}

let savedLoading: Promise<void> | null = null
// Resolves once the saved map is in memory (the refresh against the export files runs behind it).
export function loadBrowseIcons(): Promise<void> {
  // the map as last built, used as soon as the file is read (getters are empty until then and
  // the updated hooks fire); the shared export files are checked behind it
  if (savedLoading) return savedLoading
  let fileRead!: () => void
  savedLoading = new Promise<void>((r) => (fileRead = r))
  void (async () => {
    let saved: Record<string, string> = {}
    try {
      saved = (await readJson<{ data: Record<string, string> }>(file()))?.data ?? {}
    } catch {
      // unreadable: rebuilt below
    }
    if (!icons) {
      icons = saved
      if (Object.keys(saved).length) for (const fn of updatedHooks) fn()
    }
    fileRead()
    await refreshBrowseIcons()
  })()
  return savedLoading
}
const loadSaved = (): void => void loadBrowseIcons()

/* eslint-disable @typescript-eslint/no-explicit-any */
export function refreshBrowseIcons(): Promise<void> {
  return (refreshing ??= (async () => {
    let rebuilt = false
    const map = await derived(
      MAP_FILE,
      [...FILES, 'ExportRecipes'],
      async () => {
        rebuilt = true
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
      (m) => Object.keys(m).length >= 1000 // a bad download: do not keep it
    )
    if (!rebuilt || Object.keys(map).length < 1000) return
    icons = map
    for (const fn of updatedHooks) fn()
  })()
    .catch((e) => console.error('Picture map not refreshed:', e))
    .finally(() => {
      refreshing = null
    }))
}
