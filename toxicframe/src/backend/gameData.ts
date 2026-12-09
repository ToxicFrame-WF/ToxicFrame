/* eslint-disable @typescript-eslint/no-explicit-any */
import { plainLotusPath } from './lotusPath.ts'
import { cachedLoad } from './cachedLoad'
import { platform, readJson } from './platform/platform'
import { imageFor, onIconsUpdated } from './browseIcons'
import { derived, readExport } from './browseExports'
import { onCatalogUpdated, peekCatalog, type CatalogItem } from './browseCatalog'
import { onDropTablesUpdated, dropsFor, peekDropTables } from './dropTables'
import { onWikiDataUpdated, peekWikiData } from './wikiData'
import { slugFromName } from './marketSlug'
import { peekItemLookup } from './itemLookup'
import { onItemMetaUpdated } from './itemMeta'
import { slugFor } from './itemLookupCore.ts'
import { onWikiWaresUpdated, peekWikiWares } from './wikiWares'
import { loadDeExport } from './deExport'
import { fillMissing } from './deExportParse'
import {
  addDeRelics,
  buildRelicBase,
  buildShopBase,
  chancesFor,
  rewardName,
  type RelicBase,
  type ShopBase
} from './relicsCore'

export interface RelicReward {
  item: string
  slug?: string // warframe.market item name, used for prices, icons and ducats
  image?: string // icon of the actual part (chassis, barrel, ...), from the game data
  imageAlts?: string[] // other places to try when that one fails to load
  rarity: string
  chances: Record<string, number> // drop chance in % per refinement state
}

export interface RelicSummary {
  id: string
  tier: string
  name: string
  vaulted: boolean
  imageName?: string
  rewards: RelicReward[]
}

// Relics and syndicate shops from the browse.wf export files, built once per file change.
interface Sources {
  relics: RelicBase[]
  shop: Record<string, ShopBase[]>
}
const SOURCES_FILE = 'browse-gamedata-2.json' // built by derived(): { key, data }

const HOUR = 60 * 60 * 1000
const enough = (d: Sources | undefined): boolean => (d?.relics?.length ?? 0) > 500

// The saved copy is derived()'s file ({ key, data }, no age), so it counts as due at once: the
// download is derived(), which rebuilds only when a shared export file changed.
const sourcesCache = cachedLoad<Sources>({
  download: downloadSources,
  readSaved: async () => {
    const s = (
      await readJson<{ data: Sources }>(platform().dataPath(SOURCES_FILE)).catch(() => null)
    )?.data
    return s?.relics?.length ? { at: 0, data: s } : null
  },
  save: () => {}, // derived() writes the file
  empty: { relics: [], shop: {} },
  maxAge: HOUR,
  isDue: (at, now) => at === 0 || now - at >= HOUR
})
// What loadRelicData put in memory (the saved copy first, then the rebuilt one), else null.
const peekSources = sourcesCache.peek

// Call (and await) before loadRelics / getRelicDrops / getSyndicateShop so they have their data.
export async function loadRelicData(): Promise<void> {
  await sourcesCache.load()
}

async function downloadSources(): Promise<Sources> {
  const read = async (n: string): Promise<Record<string, any>> => {
    try {
      return (await readExport(n)) as Record<string, any>
    } catch {
      return {} // one missing file only costs its part
    }
  }
  const de = await loadDeExport() // never throws: a failed download leaves browse.wf alone
  const made = await derived<Sources>(
    SOURCES_FILE,
    [
      'ExportRelics',
      'ExportRewards',
      'ExportRecipes',
      'ExportSyndicates',
      'ExportCustoms',
      'dict.en'
    ],
    async () => {
      const [relics, rewards, recipes, syndicates, customs, dict] = await Promise.all(
        [
          'ExportRelics',
          'ExportRewards',
          'ExportRecipes',
          'ExportSyndicates',
          'ExportCustoms',
          'dict.en'
        ].map(read)
      )
      // cosmetics (collars, ...) are not in the item catalog: name them from the customs list
      const nameOf = (p: string): string | undefined => {
        const t = dict[customs[p]?.name]
        return typeof t === 'string' ? t.replace(/\s+/g, ' ').trim() || undefined : undefined
      }
      const allRecipes = fillMissing(recipes, de.recipes)
      return {
        relics: addDeRelics(
          buildRelicBase(relics, rewards, allRecipes, nameOf),
          de.relics,
          allRecipes,
          nameOf
        ),
        shop: buildShopBase(syndicates, allRecipes, nameOf)
      }
    },
    enough,
    String(de.stamp)
  )
  if (!enough(made)) throw new Error('relic data too small') // keep what is in memory
  return made
}

let cache: RelicSummary[] | null = null

// "Wukong Prime Chassis Blueprint": the catalog names the path itself, else what it builds
function nameFor(
  cat: Record<string, CatalogItem>,
  r: { path: string; result?: string; resultName?: string }
): string | undefined {
  const own = cat[r.path]?.name
  if (own) return own
  const built = (r.result && cat[r.result]?.name) || r.resultName
  return built ? `${built} Blueprint` : undefined
}

export function loadRelics(): RelicSummary[] {
  if (cache) return cache
  const src = peekSources()
  const cat = peekCatalog()?.items
  if (!src || !cat) return [] // nothing to build from yet: try again next call

  const dt = peekDropTables()
  const look = peekItemLookup()
  // relics only DE's export knows have no picture; every relic of a tier looks the same
  const tierPic = new Map<string, string>()
  for (const r of src.relics) {
    const pic = imageFor(r.id)
    if (pic && !tierPic.has(r.tier)) tierPic.set(r.tier, pic)
  }
  const result: RelicSummary[] = src.relics.map((r) => {
    const key = `${r.tier} ${r.name} Relic`.toLowerCase()
    const byState = dt?.relics[key]
    return {
      id: r.id,
      tier: r.tier,
      name: r.name,
      // vaulted = no longer in DE's drop tables (as @wfcd did); `vaultedAt` misses many old relics
      vaulted: dt && r.tier !== 'Requiem' ? !dt.items[key]?.length : r.vaulted,
      imageName:
        imageFor(r.id) ??
        (r.icon ? `https://browse.wf${r.icon}` : undefined) ??
        tierPic.get(r.tier),
      rewards: r.rewards.map((rw) => {
        const base = nameFor(cat, rw)
        const item = base ? rewardName(base, rw.count) : 'Unknown'
        const alt = rw.result ? imageFor(rw.result) : undefined
        // a blueprint of a whole item (Forma, a weapon) shows that item; parts keep their own icon
        const whole = rw.result && cat[rw.result] && cat[rw.result].category !== 'Components'
        const image = (whole ? alt : undefined) ?? imageFor(rw.path)
        return {
          item,
          slug: look && base ? slugFor(look, rw.path, item) : undefined,
          image,
          imageAlts: alt && alt !== image ? [alt] : [],
          rarity: rw.rarity,
          chances: chancesFor(item, rw.rarity, byState)
        }
      })
    }
  })
  // without item meta some slugs are missing and without the drop tables the chances are DE's
  // fixed odds: build again next time
  if (look && dt) cache = result
  return result
}

// Drop locations for one relic (by its Intact unique name), for the "Where to find it" list.
export function getRelicDrops(id: string): { location: string; chance: number; note?: string }[] {
  const relic = peekSources()?.relics.find((r) => r.id === id)
  if (!relic) return []
  const drops = dropsFor(`${relic.tier} ${relic.name} Relic`)
  // Requiem I-IV left the drop tables in Update 42 (wiki, checked 2026-11-21); the only source
  // left is Palladino's shop, which the drop data doesn't list
  if (relic.tier === 'Requiem' && !drops.length)
    return [
      { location: 'Palladino, Iron Wake (Earth)', chance: 0, note: '10 Riven Slivers, 10 a week' }
    ]
  const byLocation = new Map<string, number>()
  for (const d of drops)
    byLocation.set(d.location, Math.max(byLocation.get(d.location) ?? 0, d.chance))
  return [...byLocation.entries()]
    .map(([location, chance]) => ({ location, chance }))
    .sort((a, b) => b.chance - a.chance)
}

// The in-game icon of the Void Traces resource (shown next to the trace counter).
let voidTraceIcon: string | null | undefined
export function getVoidTraceIcon(): string | null {
  if (voidTraceIcon !== undefined) return voidTraceIcon
  const cat = peekCatalog()?.items
  if (!cat) return null
  const found = Object.values(cat).find((i) => i.name === 'Void Traces')
  return (voidTraceIcon = imageFor(found?.uniqueName) ?? null)
}

// Picture for any weapon, Warframe or mod by name (used for Baro, Prime Resurgence, the Circuit).
const IMAGE_CATEGORIES = new Set([
  'Warframes',
  'Primary',
  'Secondary',
  'Melee',
  'Arch-Gun',
  'Arch-Melee',
  'Archwing',
  'Sentinels',
  'Pets',
  'Mods'
])
let imagesByName: Map<string, string> | null = null

const plainPath = plainLotusPath

// Worldstate entries carry the game path (with an extra "/StoreItems" part), which matches far
// more reliably than the display name.
function findImageByUnique(uniqueName?: string): string | undefined {
  return uniqueName ? imageFor(plainPath(uniqueName)) : undefined
}

// Item name by game path (as world-state rewards and shops give them), if the item list knows it.
export function findItemName(uniqueName: string): string | undefined {
  return peekCatalog()?.items[plainPath(uniqueName)]?.name
}

// Prime Resurgence packs are called e.g. "M P V Nidus Saryn Prime Dual Pack": use the first
// frame's picture ("Nidus Prime").
function packImage(name: string): string | undefined {
  const m = /^M P V (\w+)(?: \w+)* Prime (?:Single|Dual|Triple)? ?Pack$/i.exec(name)
  return m ? findItemImage(`${m[1]} Prime`) : undefined
}

export function findItemImage(name: string, uniqueName?: string): string | undefined {
  const byPath = findImageByUnique(uniqueName)
  if (byPath) return byPath
  const byName = findImageByName(name)
  return byName ?? packImage(name)
}

function findImageByName(name: string): string | undefined {
  if (!imagesByName) {
    const cat = peekCatalog()?.items
    if (!cat) return undefined // not built yet: do not keep an empty index
    const map = new Map<string, string>()
    for (const i of Object.values(cat)) {
      const key = i.name.toLowerCase()
      if (IMAGE_CATEGORIES.has(i.category) && !map.has(key)) {
        const url = imageFor(i.uniqueName)
        if (url) map.set(key, url)
      }
    }
    imagesByName = map
  }
  const lower = name.toLowerCase()
  return (
    imagesByName.get(lower) ??
    imagesByName.get(lower.replace(/ (collection|access|pack|bundle|set)$/, ''))
  )
}

// What each syndicate sells: ExportSyndicates' favours (standing cost, rank), with the wiki's
// lists adding what the favours lack.
export interface ShopItem {
  name: string
  image?: string
  slug?: string
  kind: ShopKind // tab in the shop pop-up
  card?: ShopCard // mods and arcanes: what their card shows
  cost?: number // standing, where known
  currency?: string // what cost is paid in when not standing (Nightcap: Fergolyte)
  rank?: number // syndicate rank needed
}
export interface ShopCard {
  rarity?: string
  polarity?: string
  drain?: number
  maxRank?: number
  type?: string
}
// mods: rarity, polarity, drain, ranks; arcanes: rarity and ranks (from their level stats)
function shopCard(kind: ShopKind, i?: CatalogItem): ShopCard | undefined {
  if (!i || (kind !== 'Mods' && kind !== 'Arcanes')) return undefined
  return {
    rarity: i.rarity,
    polarity: i.polarity,
    drain: i.baseDrain,
    maxRank: i.fusionLimit ?? (i.levelStats ? i.levelStats.length - 1 : undefined),
    type: i.type
  }
}
export type ShopKind = 'Mods' | 'Arcanes' | 'Weapons' | 'Blueprints' | 'Other'
const WEAPONS = new Set(['Primary', 'Secondary', 'Melee', 'Arch-Gun', 'Arch-Melee'])
function shopKind(name: string, category?: string): ShopKind {
  if (/Blueprint$/.test(name)) return 'Blueprints'
  if (category === 'Mods' || category === 'Arcanes') return category
  return category && WEAPONS.has(category) ? 'Weapons' : 'Other'
}
let shop: Record<string, ShopItem[]> | null = null
// the picture map or a source changed: drop caches built from them
export function resetGameDataImages(): void {
  voidTraceIcon = undefined
  cache = null
  imagesByName = null
  shop = null
  byName = null
}
onCatalogUpdated(resetGameDataImages)
onDropTablesUpdated(resetGameDataImages)
onWikiDataUpdated(resetGameDataImages)
onWikiWaresUpdated(resetGameDataImages)
onIconsUpdated(resetGameDataImages)
onItemMetaUpdated(resetGameDataImages)
sourcesCache.onUpdated(resetGameDataImages)

// the market slug by unique name (else wording rules); a plain name slug before item meta exists
const shopSlug = (uniqueName: string | undefined, name: string): string => {
  const l = peekItemLookup()
  return (l && slugFor(l, uniqueName, name)) || slugFromName(name)
}

export function getSyndicateShop(): Record<string, ShopItem[]> {
  if (shop) return shop
  const src = peekSources()
  const cat = peekCatalog()?.items
  if (!src || !cat) return {} // not built yet: try again next call

  const modImages = peekWikiData()?.mods ?? {}
  const out: Record<string, ShopItem[]> = {}
  for (const [key, list] of Object.entries(src.shop)) {
    const seen = new Set<string>()
    out[key] = []
    for (const f of list) {
      const item = cat[f.path]
      const name = nameFor(cat, f)
      // cosmetics, sigils and decorations have no catalog entry: left out of the shop list
      if (!name || seen.has(name.toLowerCase())) continue
      seen.add(name.toLowerCase())
      const kind = shopKind(name, item?.category)
      const card = kind === 'Mods' || kind === 'Arcanes'
      out[key].push({
        name,
        // mod and arcane cards use the wiki's card picture
        image: (card ? modImages[f.path]?.image : undefined) ?? imageFor(f.path),
        slug: (item ? item.tradable : f.tradable) ? shopSlug(f.path, name) : undefined,
        kind,
        card: shopCard(kind, item),
        cost: f.cost,
        rank: f.rank
      })
    }
  }

  // wares the favours list lacks: the wiki's lists fill in
  const byItemName = new Map<string, CatalogItem>()
  for (const i of Object.values(cat)) if (!byItemName.has(i.name)) byItemName.set(i.name, i)
  for (const [key, wares] of Object.entries(peekWikiWares())) {
    const list = (out[key] ??= [])
    const have = new Set(list.map((x) => x.name.toLowerCase()))
    for (const [name, from, cost, rank, wikiFile, currency] of wares) {
      if (have.has(name.toLowerCase())) continue
      const i = byItemName.get(name)
      // blueprints and parts aren't stored by their shop name: picture of the item they build
      const pic = i ?? byItemName.get(name.replace(/ Blueprint$/, '')) ?? byItemName.get(from)
      const kind = shopKind(name, i?.category)
      list.push({
        name,
        // the wiki's own picture where the item data has none (newer items, decorations, ...)
        image:
          (pic && imageFor(pic.uniqueName)) ??
          `https://wiki.warframe.com/images/${encodeURIComponent(wikiFile)}`,
        slug: i?.tradable ? shopSlug(i.uniqueName, name) : undefined,
        kind,
        card: shopCard(kind, i),
        cost,
        currency,
        rank
      })
    }
  }
  // slugs guessed from names (no item lookup yet) are not kept: the item meta event rebuilds
  return peekItemLookup() ? (shop = out) : out
}

// How many of each tradable part a set needs ("Kestrel Prime" -> blade 2, blueprint 1, grip 1),
// keyed by the game's component name in lower case. Empty when the item is unknown.
let byName: Map<string, CatalogItem> | null = null
export function setPartCounts(base: string): Map<string, number> {
  const cat = peekCatalog()?.items
  if (!cat) return new Map() // not built yet: do not keep an empty index
  if (!byName) {
    byName = new Map()
    for (const i of Object.values(cat))
      if (i.components && !byName.has(i.name.toLowerCase())) byName.set(i.name.toLowerCase(), i)
  }
  const out = new Map<string, number>()
  for (const c of byName.get(base.toLowerCase())?.components ?? [])
    if (c.tradable && c.name) out.set(c.name.toLowerCase(), c.itemCount ?? 1)
  return out
}
