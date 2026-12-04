import { loadCatalog } from './browseCatalog'
import { loadDropTables } from './dropTables'
import { loadWikiData } from './wikiData'
import { loadModStats } from './modStats'
import { loadRelicData } from './gameData'
import { getStarchartData } from './starchart'
import { loadBrowseIcons, refreshBrowseIcons } from './browseIcons'
import { loadSavedItemMeta } from './itemMeta'
import { loadMarketStats } from './marketScan'

// Item data is built from several downloaded sources (browse.wf, DE drop tables and export, wiki).
// The getters read them synchronously, so the first request waits until all have loaded once.
let sources: Promise<unknown> | null = null
const loadAll = (): Promise<unknown> =>
  Promise.allSettled([
    loadBrowseIcons(),
    loadSavedItemMeta(),
    loadMarketStats(),
    loadCatalog(),
    loadDropTables(),
    loadWikiData(),
    loadModStats(),
    loadRelicData(),
    getStarchartData()
  ])
export const itemData = (): Promise<unknown> => (sources ??= loadAll())

// Re-checks every source (each downloads only when its own copy is a week old); changed data fires
// the on*Updated hooks. Called on a timer, as itemData() itself waits only for the first load.
export const refreshItemData = (): Promise<unknown> =>
  sources ? Promise.allSettled([refreshBrowseIcons(), loadAll()]) : itemData()
