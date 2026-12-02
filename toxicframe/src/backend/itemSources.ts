import { loadCatalog } from './browseCatalog'
import { loadDropTables } from './dropTables'
import { loadWikiData } from './wikiData'
import { loadModStats } from './modStats'
import { loadRelicData } from './gameData'
import { getStarchartData } from './starchart'
import { loadBrowseIcons } from './browseIcons'
import { loadSavedItemMeta } from './itemMeta'
import { loadMarketStats } from './marketScan'

// Item data is built from several downloaded sources (browse.wf, DE drop tables and export, wiki).
// The getters read them synchronously, so the first request waits until all have loaded once.
let sources: Promise<unknown> | null = null
export const itemData = (): Promise<unknown> =>
  (sources ??= Promise.allSettled([
    loadBrowseIcons(),
    loadSavedItemMeta(),
    loadMarketStats(),
    loadCatalog(),
    loadDropTables(),
    loadWikiData(),
    loadModStats(),
    loadRelicData(),
    getStarchartData()
  ]))
