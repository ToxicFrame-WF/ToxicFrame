// Catalog of every mastery-giving item, built once from the browse.wf catalog. The renderer joins this
// with the owned inventory (from the helper) to work out mastery rank, owned/mastered counts and
// the best items left to rank up. All item-specific numbers live here so the renderer stays data-only.

import { fallbackImage, imageFor, onIconsUpdated } from './browseIcons'
import { onCatalogUpdated, peekCatalog } from './browseCatalog'
import { loadRelics } from './gameData'
import { cleanName, countsForMastery, vaultedItems } from './masteryCore'
import { peekStarchart } from './starchart'

// productCategory (the inventory section an item is stored under) -> mastery group.
const FRAME_CATS = ['Suits', 'SpaceSuits', 'MechSuits']
const COMPANION_CATS = ['Sentinels', 'KubrowPets', 'MoaPets', 'ZanukaPets', 'CreaturePets']
// everything else masterable is a weapon (LongGuns, Pistols, Melee, SpaceGuns, SpaceMelee,
// SentinelWeapons, OperatorAmps, SpecialItems, ...)

export type MasteryGroup = 'frame' | 'weapon' | 'companion'

export interface MasteryItem {
  uniqueName: string
  name: string
  group: MasteryGroup
  productCategory: string
  maxRank: number // 30, or 40 for Kuva/Tenet/Coda/Paracesis and Necramechs
  pointsPerRank: number // 200 frames/companions, 100 weapons
  imageName?: string
  imageFallback?: string
  isPrime: boolean
  tradable: boolean
  vaulted: boolean
}

export interface MasteryCatalog {
  items: MasteryItem[]
  totals: { frame: number; weapon: number; companion: number }
  nodes: { normal: number; steelPath: number }
}

let cache: MasteryCatalog | null = null
export const resetMasteryCache = (): void => {
  cache = null
}

function groupOf(pc: string): MasteryGroup {
  if (FRAME_CATS.includes(pc)) return 'frame'
  if (COMPANION_CATS.includes(pc)) return 'companion'
  return 'weapon'
}

onCatalogUpdated(resetMasteryCache)
onIconsUpdated(resetMasteryCache)

export function getMasteryCatalog(): MasteryCatalog {
  if (cache) return cache
  const catalog = peekCatalog()
  const items: MasteryItem[] = []
  const totals = { frame: 0, weapon: 0, companion: 0 }
  const raw = Object.values(catalog?.items ?? {}).filter(
    (i) => i.masterable && i.productCategory && countsForMastery(i.uniqueName)
  )
  const relics = loadRelics()
  const vaulted = vaultedItems(
    raw.filter((i) => i.isPrime).map((i) => cleanName(i.name)),
    relics
  )

  for (const i of raw) {
    const group = groupOf(i.productCategory!)
    // Necramechs rank to 40; so do Kuva/Tenet/Coda/Paracesis (maxLevelCap === 40).
    const maxRank = i.maxLevelCap === 40 || i.productCategory === 'MechSuits' ? 40 : 30
    items.push({
      uniqueName: i.uniqueName,
      name: cleanName(i.name),
      group,
      productCategory: i.productCategory!,
      maxRank,
      pointsPerRank: group === 'weapon' ? 100 : 200,
      imageName: imageFor(i.uniqueName),
      imageFallback: fallbackImage(i.uniqueName),
      isPrime: Boolean(i.isPrime),
      tradable: Boolean(i.tradable),
      vaulted: vaulted.has(cleanName(i.name))
    })
    totals[group] += 1
  }

  // Regular star-chart nodes from ExportRegions; Steel Path reuses the same nodes.
  const normal = peekStarchart()?.normalCount ?? 0
  const result = { items, totals, nodes: { normal, steelPath: normal } }
  // a result built before the catalog, relics or regions were there must not stick
  if (catalog && relics.length && normal) cache = result
  return result
}
