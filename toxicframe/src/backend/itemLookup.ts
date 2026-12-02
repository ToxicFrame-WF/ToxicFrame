import { buildLookup, type ItemLookup } from '../renderer/src/itemLookup'
import { getItemMeta, peekItemMeta, type ItemMeta } from './itemMeta'
import { getMarketStats } from './marketScan'

let built: { meta: ItemMeta; setCount: number; l: ItemLookup } | null = null
function build(meta: ItemMeta): ItemLookup {
  const sets = getMarketStats().sets
  const setCount = Object.keys(sets).length
  // rebuilt only when the item meta was replaced or the scan found more sets
  if (!built || built.meta !== meta || built.setCount !== setCount)
    built = { meta, setCount, l: buildLookup(meta, sets) }
  return built.l
}

export const getItemLookup = async (): Promise<ItemLookup> => build(await getItemMeta())

/** Sync, for code that cannot wait: null until item meta has been downloaded once. */
export function peekItemLookup(): ItemLookup | null {
  const meta = peekItemMeta()
  return meta && build(meta)
}
