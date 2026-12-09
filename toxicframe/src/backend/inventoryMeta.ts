// Display metadata for the Inventory page: mods, arcanes and prime parts keyed by their internal
// unique name, so the renderer can turn raw inventory entries into cards. Built from the browse.wf
// catalog, drop tables and wiki data (see inventoryMetaCore.ts) and cached once every source is
// loaded. Plat prices come from warframe.market (orderBook) and ducats from itemMeta in the
// renderer; this only supplies names, images, rarity, max rank and the market slug.

import { imageFor, onIconsUpdated } from './browseIcons'
import { onCatalogUpdated, peekCatalog } from './browseCatalog'
import { dropsFor, onDropTablesUpdated, peekDropTables } from './dropTables'
import { onWikiDataUpdated, peekWikiData } from './wikiData'
import { onModStatsUpdated, peekModStats } from './modStats'
import { peekItemLookup } from './itemLookup'
import { getSyndicateShop } from './gameData'
import { onWikiWaresUpdated, peekWikiWares } from './wikiWares'
import {
  buildInventoryMeta,
  buildItemDetail,
  buildModDetail,
  buildResourceCatalog,
  buildWarframeDetail,
  type ItemDetail,
  type InventoryMeta,
  type ModDetail,
  type ResourceMeta,
  type Sources,
  type WarframeDetail
} from './inventoryMetaCore'

export type { InvKind, InvMeta, InventoryMeta, ResourceMeta } from './inventoryMetaCore'
export type { ItemDetail, ModDetail, WarframeDetail } from './inventoryMetaCore'

// null when the catalog is missing; the other sources only improve the result
function sources(): Sources | null {
  const catalog = peekCatalog()
  if (!catalog) return null
  return {
    catalog,
    wiki: peekWikiData(),
    drops: dropsFor,
    modStats: peekModStats(),
    lookup: peekItemLookup(),
    image: (u) => imageFor(u),
    shops: getSyndicateShop,
    wares: peekWikiWares
  }
}

let cache: InventoryMeta | null = null
let resourceCache: ResourceMeta[] | null = null
let shardCache: ArchonShard[] | null = null

export function getInventoryMeta(): InventoryMeta {
  if (cache) return cache
  const s = sources()
  if (!s) return {}
  const meta = buildInventoryMeta(s)
  // without item meta the slugs are name guesses, without wiki data the pictures are plain: build again
  if (s.lookup && s.wiki) cache = meta
  return meta
}

export function getResourceCatalog(): ResourceMeta[] {
  if (resourceCache) return resourceCache
  const s = sources()
  if (!s) return []
  const out = buildResourceCatalog(s)
  if (peekDropTables()) resourceCache = out
  return out
}

export function getModDetail(uniqueName: string): ModDetail | null {
  const s = sources()
  return s && buildModDetail(s, uniqueName)
}

export function getWarframeDetail(uniqueName: string): WarframeDetail | null {
  const s = sources()
  return s && buildWarframeDetail(s, uniqueName)
}

export function getItemDetail(uniqueName: string): ItemDetail | null {
  const s = sources()
  return s && buildItemDetail(s, uniqueName)
}

// cached rows hold image URLs and drops; drop them when a source changes (browse.wf icon map on first run)
export function resetInventoryMetaImages(): void {
  cache = null
  resourceCache = null
  shardCache = null
}
for (const on of [
  onCatalogUpdated,
  onDropTablesUpdated,
  onWikiDataUpdated,
  onModStatsUpdated,
  onWikiWaresUpdated
])
  on(resetInventoryMetaImages)
onIconsUpdated(resetInventoryMetaImages)

// Archon shard colours with their inventory unique names, images and effect tables (regular +
// Tauforged). Effect values are from the Warframe wiki (Tauforged = 1.5x regular); the wiki notes
// this table "may not be completely correct", so treat values as a guide.
export interface ShardEffect {
  name: string
  regular: string
  tauforged: string
}
export interface ArchonShard {
  color: string
  hex: string
  effects: ShardEffect[]
  regular: { uniqueName: string; image?: string }
  tauforged: { uniqueName: string; image?: string }
}

const E = (name: string, regular: string, tauforged: string): ShardEffect => ({
  name,
  regular,
  tauforged
})

const SHARD_DEFS: { color: string; hex: string; archon: string; effects: ShardEffect[] }[] = [
  {
    color: 'Crimson',
    hex: '#e0533d',
    archon: 'Amar',
    effects: [
      E('Ability strength', '+10% Strength', '+15% Strength'),
      E('Ability duration', '+10% Duration', '+15% Duration'),
      E('Melee critical damage', '+25%', '+37.5%'),
      E('Primary status chance', '+25%', '+37.5%'),
      E('Secondary critical chance', '+25%', '+37.5%')
    ]
  },
  {
    color: 'Amber',
    hex: '#e0a93d',
    archon: 'Nira',
    effects: [
      E('Max energy on spawn', '+30%', '+45%'),
      E('Health orb effectiveness', '+100%', '+150%'),
      E('Energy orb effectiveness', '+50%', '+75%'),
      E('Casting speed', '+25%', '+37.5%'),
      E('Parkour velocity', '+15%', '+22.5%')
    ]
  },
  {
    color: 'Azure',
    hex: '#3da6e0',
    archon: 'Boreal',
    effects: [
      E('Max health', '+150', '+225'),
      E('Shield capacity', '+150', '+225'),
      E('Armor', '+150', '+225'),
      E('Energy max', '+50', '+75'),
      E('Health regen', '+5 /s', '+7.5 /s')
    ]
  },
  {
    color: 'Emerald',
    hex: '#3de08a',
    archon: 'Green',
    effects: [
      E('Toxin status damage', '+30%', '+45%'),
      E('Health on toxin hit', '+2', '+3'),
      E('Ability damage vs corrosion', '+10%', '+15%'),
      E('Max corrosion stacks', '+2', '+3')
    ]
  },
  {
    color: 'Topaz',
    hex: '#e0773d',
    archon: 'Orange',
    effects: [
      E('Health per blast kill', '1 (cap 300)', '2 (cap 450)'),
      E('Shield regen on blast kill', '+5', '+7.5'),
      E('Secondary crit per heat kill', '1% (cap 50%)', '1.5% (cap 75%)'),
      E('Ability damage vs radiation', '+10%', '+15%')
    ]
  },
  {
    color: 'Violet',
    hex: '#b03de0',
    archon: 'Violet',
    effects: [
      E('Ability damage vs electricity', '+10%', '+15%'),
      E('Primary electricity damage', '+30%', '+45%'),
      E('Melee critical damage', '+25%', '+37.5%'),
      E('Health ↔ energy pickups', '+20%', '+30%')
    ]
  }
]

export function getArchonShards(): ArchonShard[] {
  if (shardCache) return shardCache
  // Pictures from wiki.warframe.com (file names verified 2026-11-15); @wfcd's Tauforged images are dark.
  const wiki = (file: string): string => `https://wiki.warframe.com/images/${file}`
  const base = '/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystal'
  shardCache = SHARD_DEFS.map((d) => ({
    color: d.color,
    hex: d.hex,
    effects: d.effects,
    regular: { uniqueName: `${base}${d.archon}`, image: wiki(`${d.color}ArchonShard.png`) },
    tauforged: {
      uniqueName: `${base}${d.archon}Mythic`,
      image: wiki(`Tauforged${d.color}ArchonShard.png`)
    }
  }))
  return shardCache
}
