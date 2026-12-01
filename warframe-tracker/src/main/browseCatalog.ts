import { platform, readJson } from './platform/platform'
import { derived, readExport } from './browseExports'
import { loadDeExport } from './deExport'
import { mergeDeCatalog } from './deExportParse'
import { buildCatalog, type Catalog } from './catalogCore'

// The item catalog (credit: https://browse.wf), built from the shared export files and rebuilt when
// they change. Pictures are not in it: call imageFor(uniqueName) at use time.
export type { Catalog, CatalogItem, CatalogComponent } from './catalogCore'

const CATALOG_FILE = 'browse-catalog-4.json' // built by derived(): { key, data }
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
let loading: Promise<Catalog> | null = null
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

export function loadCatalog(): Promise<Catalog> {
  return (loading ??= (async () => {
    let rebuilt = false
    const de = await loadDeExport() // never throws: a failed download leaves browse.wf alone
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
        return buildCatalog(merged.exports, merged.dict)
      },
      (c) => Object.keys(c.items).length >= MIN_ITEMS,
      String(de.stamp)
    )
    if (Object.keys(made.items).length < MIN_ITEMS) throw new Error('catalog too small')
    catalog = made
    if (rebuilt) for (const fn of updatedHooks) fn()
    return made
  })().catch((e) => {
    loading = null
    throw e
  }))
}
