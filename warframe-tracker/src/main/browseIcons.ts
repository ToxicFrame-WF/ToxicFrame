import { app } from 'electron'
import { join } from 'path'
import { readFileSync } from 'fs'
import { derived, readExport } from './browseExports'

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
const file = (): string => join(app.getPath('userData'), MAP_FILE)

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
  return icon ? BASE + icon : undefined
}

// browse.wf picture when there is one, else the old @wfcd picture by file name.
// shortcut: keeps the warframestat.us fallback until all item data comes from browse.wf.
// The old picture host, as a backup: browse.wf lacks files for some brand-new items (404).
export const cdnImage = (imageName?: string): string | undefined =>
  imageName ? `https://cdn.warframestat.us/img/${imageName}` : undefined

export function imageFor(uniqueName: string | undefined, imageName?: string): string | undefined {
  return (
    browseIcon(uniqueName) ??
    (imageName ? `https://cdn.warframestat.us/img/${imageName}` : undefined)
  )
}

export const allBrowseIcons = (): Record<string, string> => {
  if (!icons) loadSaved()
  return icons ?? {}
}

function loadSaved(): void {
  // the map as last built, used at once; the shared export files are checked behind it
  try {
    icons = (JSON.parse(readFileSync(file(), 'utf8')) as { data: Record<string, string> }).data
  } catch {
    icons = {}
  }
  void refreshBrowseIcons()
}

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
