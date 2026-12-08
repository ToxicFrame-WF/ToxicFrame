import { itemData } from '../itemSources'
import { loadRelics, getRelicDrops, getSyndicateShop, getVoidTraceIcon } from '../gameData'
import { getItemMeta } from '../itemMeta'
import { getPlanetIcons } from '../planetIcons'
import { getMasteryIcons } from '../masteryIcons'
import { wikiAcquisition } from '../wikiAcquisition'
import { getMasteryCatalog } from '../masteryData'
import { getStarchartData } from '../starchart'
import {
  getInventoryMeta,
  getModDetail,
  getWarframeDetail,
  getItemDetail,
  getResourceCatalog,
  getArchonShards
} from '../inventoryMeta'
import { getCraftables } from '../craftingData'
import { getRecipeMap } from '../recipes'
import { imageFor } from '../browseIcons'

// IPC handlers shared by the Electron main process and the Tauri backend webview. Electron-free.
export const itemHandlers: Record<string, (...args: never[]) => unknown> = {
  'relics:list': async () => (await itemData(), loadRelics()),
  'relics:drops': async (id: string) => (await itemData(), getRelicDrops(String(id))),
  'items:meta': () => getItemMeta(),
  'syndicates:shop': async () => (await itemData(), getSyndicateShop()),
  'icons:planets': () => getPlanetIcons(),
  'icons:voidTraces': async () => (await itemData(), getVoidTraceIcon()),
  'mastery:icons': () => getMasteryIcons(),
  'icons:items': async (names: string[]) => (
    await itemData(),
    Object.fromEntries((Array.isArray(names) ? names : []).map((n) => [n, imageFor(String(n))]))
  ),
  'wiki:acquisition': (item: string) => wikiAcquisition(String(item)),
  'mastery:catalog': async () => (await itemData(), getMasteryCatalog()),
  'mastery:starchart': () => getStarchartData(),
  'inventory:meta': async () => (await itemData(), getInventoryMeta()),
  'inventory:modDetail': async (u: string) => (await itemData(), getModDetail(String(u))),
  'inventory:warframeDetail': async (u: string) => (await itemData(), getWarframeDetail(String(u))),
  'inventory:itemDetail': async (u: string) => (await itemData(), getItemDetail(String(u))),
  'inventory:resources': async () => (await itemData(), getResourceCatalog()),
  'inventory:shards': () => getArchonShards(),
  'crafting:catalog': async () => (await itemData(), getCraftables()),
  'crafting:recipes': () => getRecipeMap()
}
