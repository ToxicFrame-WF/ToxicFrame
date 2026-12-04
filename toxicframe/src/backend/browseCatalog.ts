import { platform, readJson } from './platform/platform'
import { memoFor } from './memoFor'
import { derived, readExport } from './browseExports'
import { loadDeExport } from './deExport'
import { loadWikiData } from './wikiData'
import { mergeDeCatalog, mergeWikiMods } from './deExportParse'
import { buildCatalog, type Catalog } from './catalogCore'

// The item catalog (credit: https://browse.wf), built from the shared export files and rebuilt when
// they change. Pictures are not in it: call imageFor(uniqueName) at use time.
export type { Catalog, CatalogItem, CatalogComponent } from './catalogCore'

const CATALOG_FILE = 'browse-catalog-5.json' // built by derived(): { key, data }
const FILES = [
  'ExportWarframes',
  'ExportWeapons',
  'ExportSentinels',
  'ExportUpgrades',
  'ExportAvionics',
  'ExportFocusUpgrades',
  'ExportArcanes',
  'ExportResources',
  'ExportRecipes',
  'ExportGear',
  'dict.en'
]
const MIN_ITEMS = 2000 // fewer means a bad download: do not keep it

let catalog: Catalog | null = null
let saved = false
const updatedHooks: Array<() => void> = []
// callers that cached catalog data register here to rebuild it once a new catalog replaces the old one
export const onCatalogUpdated = (fn: () => void): void => {
  updatedHooks.push(fn)
}

// Loaded catalog, else null. The first call also starts reading the copy saved on disk (no
// download), which fills it in a moment later.
export function peekCatalog(): Catalog | null {
  if (!catalog && !saved) {
    saved = true
    void readJson<{ data: Catalog }>(platform().dataPath(CATALOG_FILE))
      .then((s) => {
        if (!catalog && Object.keys(s?.data?.items ?? {}).length >= MIN_ITEMS) {
          catalog = s!.data
          for (const fn of updatedHooks) fn() // callers got null before
        }
      })
      .catch(() => {}) // nothing saved yet
  }
  return catalog
}

// Re-checked after an hour: derived() asks the export store, which downloads only when a source is
// a week old, and the catalog is rebuilt (hooks fire) only when a source changed.
export const loadCatalog = memoFor(
  (): Promise<Catalog> => {
    return (async () => {
      let rebuilt = false
      const de = await loadDeExport() // never throws: a failed download leaves browse.wf alone
      const wikiMods = await loadWikiData().then(
        (w) => w.mods,
        () => ({}) // the wiki only fills gaps: without it the catalog is merely smaller
      )
      const made = await derived(
        CATALOG_FILE,
        FILES,
        async () => {
          rebuilt = true
          const exports: Record<string, unknown> = {}
          for (const f of FILES.slice(0, -1))
            try {
              exports[f] = await readExport(f)
            } catch {
              // one missing file only costs its items
            }
          const merged = mergeDeCatalog(
            exports,
            (await readExport('dict.en')) as Record<string, string>,
            de
          )
          const full = mergeWikiMods(merged.exports, merged.dict, wikiMods)
          return buildCatalog(full.exports, full.dict)
        },
        (c) => Object.keys(c.items).length >= MIN_ITEMS,
        `${de.stamp}:${JSON.stringify(wikiMods).length}` // size stands in for a wiki version
      )
      if (Object.keys(made.items).length < MIN_ITEMS) throw new Error('catalog too small')
      catalog = made
      if (rebuilt) for (const fn of updatedHooks) fn()
      return made
    })()
  },
  60 * 60 * 1000
)
