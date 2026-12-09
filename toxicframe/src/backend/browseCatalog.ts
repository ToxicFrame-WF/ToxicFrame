import { platform, readJson } from './platform/platform'
import { cachedLoad } from './cachedLoad'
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
const HOUR = 60 * 60 * 1000
const enough = (c: Catalog | undefined): boolean => Object.keys(c?.items ?? {}).length >= MIN_ITEMS

// The saved copy is derived()'s file ({ key, data }, no age), so it counts as due at once: the
// download is derived(), which asks the export store and rebuilds only when a source changed.
const cache = cachedLoad<Catalog>({
  download: async () => {
    const de = await loadDeExport() // never throws: a failed download leaves browse.wf alone
    const wikiMods = await loadWikiData().then(
      (w) => w.mods,
      () => ({}) // the wiki only fills gaps: without it the catalog is merely smaller
    )
    const made = await derived(
      CATALOG_FILE,
      FILES,
      async () => {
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
      enough,
      `${de.stamp}:${JSON.stringify(wikiMods).length}` // size stands in for a wiki version
    )
    if (!enough(made)) throw new Error('catalog too small')
    return made
  },
  readSaved: async () => {
    const s = await readJson<{ data: Catalog }>(platform().dataPath(CATALOG_FILE)).catch(() => null)
    return s && enough(s.data) ? { at: 0, data: s.data } : null
  },
  save: () => {}, // derived() writes the file
  empty: { items: {} },
  maxAge: HOUR,
  isDue: (at, now) => at === 0 || now - at >= HOUR
})

// callers that cached catalog data register here to rebuild it once a new catalog replaces the old one
export const onCatalogUpdated = cache.onUpdated

// Loaded catalog, else null. The first call also starts reading the copy saved on disk (no
// download), which fills it in a moment later.
export const peekCatalog = cache.peek

// Re-checked after an hour: derived() asks the export store, which downloads only when a source is
// a week old, and the catalog is rebuilt (listeners fire) only when a source changed.
export async function loadCatalog(): Promise<Catalog> {
  const c = await cache.load()
  if (!enough(c)) throw new Error('catalog too small')
  return c
}
