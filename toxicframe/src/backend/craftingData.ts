// Craftable-item catalog for the Crafting helper: every buildable, masterable item with its
// bill of materials (resources, the blueprint, and sub-components to craft), built once from
// the browse.wf catalog. The renderer aggregates these across the player's favourites into a shopping list.

import { imageFor, onIconsUpdated } from './browseIcons'
import { cleanName, countsForMastery } from './masteryCore'
import { onCatalogUpdated, peekCatalog, type CatalogComponent } from './browseCatalog'

export type CompKind = 'resource' | 'blueprint' | 'component'

export interface CraftComponent {
  uniqueName: string
  name: string
  itemCount: number
  kind: CompKind
  image?: string
}

export interface CraftItem {
  uniqueName: string
  name: string
  type: string
  masteryReq: number
  productCategory?: string
  image?: string
  buildPrice: number
  components: CraftComponent[]
}

function kindOf(c: CatalogComponent): CompKind {
  const u = c.uniqueName
  if (!u.includes('/Recipes/')) return 'resource'
  return c.name === 'Blueprint' ? 'blueprint' : 'component'
}

// a part is named after its item in the catalog ("<ARCHWING> Amesha Harness" -> "Harness")
const part = (c: CatalogComponent, item: string): string => {
  const base = cleanName(item) + ' '
  return c.name.startsWith(base) ? c.name.slice(base.length) : c.name
}

let cache: CraftItem[] | null = null
export const resetCraftingCache = (): void => {
  cache = null
}

onCatalogUpdated(resetCraftingCache)
onIconsUpdated(resetCraftingCache)

export function getCraftables(): CraftItem[] {
  if (cache) return cache
  const catalog = peekCatalog()
  if (!catalog) return []
  const out: CraftItem[] = []
  for (const i of Object.values(catalog.items)) {
    if (!i.masterable || !countsForMastery(i.uniqueName) || !i.components?.length) continue
    out.push({
      uniqueName: i.uniqueName,
      name: cleanName(i.name),
      type: i.type ?? 'Item',
      masteryReq: i.masteryReq ?? 0,
      productCategory: i.productCategory,
      image: imageFor(i.uniqueName),
      buildPrice: i.buildPrice ?? 0,
      components: i.components.map((c) => ({
        uniqueName: c.uniqueName,
        // the catalog drops the item's name from resources too ("Voidrig Capsule"): use the full one
        name:
          kindOf(c) === 'resource'
            ? (catalog.items[c.uniqueName]?.name ?? c.name)
            : part(c, i.name),
        itemCount: c.itemCount,
        kind: kindOf(c),
        image: imageFor(c.uniqueName)
      }))
    })
  }
  out.sort((a, b) => a.name.localeCompare(b.name))
  cache = out
  return cache
}
