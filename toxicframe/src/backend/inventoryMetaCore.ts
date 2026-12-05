// Pure builders behind inventoryMeta.ts (no Electron), so tests and scripts can run them on saved data.
import type { Catalog, CatalogItem } from './catalogCore'
import type { Drop } from './dropTablesParse'
import type { WikiData } from './wikiLuaParse'
import { slugFromName } from './marketSlug.ts'
import { buildLookup, slugFor, type ItemLookup } from '../renderer/src/itemLookup.ts'
import type { Ware } from './wikiWaresParse.ts'
import { BARO_MODS } from './baroMods.ts'
import { WIKI_RESOURCES } from './wikiResources.ts'
import { attackModes, type AttackMode } from './weaponStats.ts'

// What the builders read. Every source may be missing; callers must not cache a result built without one.
export interface Sources {
  catalog: Catalog
  wiki: WikiData | null
  drops: (name: string) => Drop[]
  modStats: Record<string, string[][]> | null
  lookup: ItemLookup | null
  image: (uniqueName: string) => string | undefined
  wares?: () => Record<string, Ware[]> // peekWikiWares(): the wiki's vendor lists
  shops?: () => Record<string, { name: string; cost?: number; rank?: number }[]> // getSyndicateShop()
}

export type InvKind = 'mod' | 'arcane' | 'part' | 'misc'
export interface InvMeta {
  kind: InvKind
  name: string
  image?: string
  rarity?: string
  modType?: string // mods: what they fit, e.g. "Shotgun", "Warframe"
  maxRank?: number
  slug?: string // warframe.market urlName, for prices/ducats/trade link
  tradable: boolean
  isPrime: boolean
  ducats?: number
  parent?: string // unique name of the item this part builds
  need?: number // how many that item's recipe uses
  group?: 'Ayatan' | 'Fish' | 'Weapons' | 'Other' // misc only: for the New items filter
}
export type InventoryMeta = Record<string, InvMeta>

export interface ResourceMeta {
  uniqueName: string
  name: string
  image?: string
  imageFallback?: string
  type?: string // "Resource", "Captura", "Equipment Adapter"...
  description?: string
  drops: { location: string; chance: number; amount?: string }[]
}

export interface ModDetail {
  name: string
  image?: string
  kind: 'mod' | 'arcane'
  modType?: string // e.g. "Warframe", "Rifle"
  rarity?: string
  drainMin?: number
  drainMax?: number
  polarity?: string
  maxRank: number
  slug?: string
  wikiUrl?: string
  levelStats: string[][] // stats per rank
  drops: { location: string; chance: number; note?: string; ducats?: number; credits?: number }[]
}

export interface WarframeDetail {
  uniqueName: string
  name: string
  description?: string
  image?: string
  wikiUrl?: string
  setSlug?: string
  stats: { health?: number; shield?: number; armor?: number; power?: number; sprint?: number }
  polarities: string[]
  aura?: string
  passive?: string
  abilities: { name: string; description: string; image?: string }[]
  components: {
    uniqueName: string
    name: string
    image?: string
    itemCount: number
    tradable: boolean
    ducats?: number
    slug?: string
    drops: { location: string; chance: number }[]
  }[]
}

export interface ItemDetail extends WarframeDetail {
  weapon?: {
    type?: string
    mr?: number
    disposition?: number
    exilus?: string
    magazine?: number
    reload?: number
    trigger?: string
    noise?: string
    accuracy?: number
    multishot?: number
    buildPrice?: number
    buildTime?: number
    modes: AttackMode[]
  }
}

// the wiki writes "Primed Bane of Grineer", the game data "Primed Bane Of Grineer": match without case
let baroIndex: Map<string, [number, number]> | null = null
const baroByName = (): Map<string, [number, number]> =>
  (baroIndex ??= new Map(Object.entries(BARO_MODS).map(([k, v]) => [k.toLowerCase(), v])))

const PART_PARENTS = new Set([
  'Warframes',
  'Primary',
  'Secondary',
  'Melee',
  'Sentinels',
  'Archwing',
  'Arch-Gun',
  'Arch-Melee',
  'Pets'
])
const WEAPON_CATS = new Set([
  'Primary',
  'Secondary',
  'Melee',
  'Arch-Gun',
  'Arch-Melee',
  'Archwing',
  'Sentinels',
  'Pets'
])

const emptyLookup = buildLookup({})
const slugOf = (s: Sources, uniqueName: string | undefined, name: string): string =>
  slugFor(s.lookup ?? emptyLookup, uniqueName, name) ?? slugFromName(name)
// tradable per the catalog, or listed on warframe.market (the catalog misses some tradable mods)
const isTradable = (s: Sources, i: CatalogItem): boolean =>
  !!i.tradable || (!!s.lookup && slugFor(s.lookup, i.uniqueName, i.name) !== undefined)
const modImage = (s: Sources, i: CatalogItem): string | undefined =>
  s.wiki?.mods[i.uniqueName]?.image ?? s.image(i.uniqueName)
const arcaneRank = (i: CatalogItem): number =>
  i.levelStats ? Math.max(0, i.levelStats.length - 1) : (i.fusionLimit ?? 0)

export function buildInventoryMeta(s: Sources): InventoryMeta {
  const meta: InventoryMeta = {}
  const items = Object.values(s.catalog.items)

  for (const m of items) {
    if (m.category !== 'Mods' && m.category !== 'Arcanes') continue
    const mod = m.category === 'Mods'
    const tradable = isTradable(s, m)
    meta[m.uniqueName] = {
      kind: mod ? 'mod' : 'arcane',
      name: m.name,
      image: modImage(s, m),
      rarity: m.rarity,
      ...(mod ? { modType: m.type?.replace(/ Mod$/, '') } : {}),
      maxRank: mod ? (m.fusionLimit ?? 0) : arcaneRank(m),
      slug: tradable ? slugOf(s, m.uniqueName, m.name) : undefined,
      tradable,
      isPrime: !!m.isPrime
    }
  }

  // Prime (and other tradable) parts are the components of craftable items.
  for (const parent of items) {
    if (!PART_PARENTS.has(parent.category)) continue
    for (const c of parent.components ?? []) {
      if (meta[c.uniqueName]) continue
      // market names are "<item> <part>", plus "blueprint" for Warframe and Archwing parts
      // (lavos_prime_chassis_blueprint) but not weapon/sentinel parts
      const parentName = parent.name.replace(/^<[^>]*>\s*/, '') // drop the "<ARCHWING> " tag
      const marketName = `${parentName} ${c.name}${
        /^(Warframes|Archwing)$/.test(parent.category) && c.name !== 'Blueprint' ? ' Blueprint' : ''
      }`
      // the export marks Wraith/Vandal parts (Epitaph Barrel...) as not tradable, warframe.market lists them
      const listed = !!s.lookup && slugFor(s.lookup, c.uniqueName, marketName) !== undefined
      if (!c.ducats && !c.tradable && !listed) continue // plain build components with no trade value
      // resources used in recipes (Thrax Plasm, Orokin Ducats, ...) belong on the Resources page
      // (only the Ignis Wraith blueprint is a real part outside /Recipes/)
      if (!/\/Recipes\/|Blueprint$/.test(c.uniqueName)) continue
      meta[c.uniqueName] = {
        kind: 'part',
        name: `${parentName} ${c.name}`.trim(),
        image: s.image(c.uniqueName),
        slug: c.tradable || listed ? slugOf(s, c.uniqueName, marketName) : undefined,
        tradable: !!c.tradable || listed,
        isPrime: /Prime/.test(parent.name),
        ducats: c.ducats,
        parent: parent.uniqueName,
        need: c.itemCount ?? 1
      }
    }
  }
  // Warframe/Archwing parts drop as "...SystemsBlueprint" (in Recipes) but the recipe lists only the
  // built "...SystemsComponent", so the unbuilt blueprint gets its own entry
  for (const [key, m] of Object.entries(meta)) {
    if (m.kind !== 'part' || !/\/Recipes\/.*Component$/.test(key)) continue
    const bp = key.replace(/Component$/, 'Blueprint')
    meta[bp] ??= { ...m, name: `${m.name} Blueprint`, slug: s.lookup?.refToSlug[bp] ?? m.slug }
  }

  // Misc: other tradable things (fish, Ayatan treasures, scenes, Prisma weapons, Necramech parts).
  // The renderer only shows the ones warframe.market lists.
  for (const i of items) {
    if (!/^(Fish|Misc|Resources|Primary|Secondary|Melee)$/.test(i.category)) continue
    if (meta[i.uniqueName] || !isTradable(s, i)) continue
    meta[i.uniqueName] = {
      kind: 'misc',
      name: i.name,
      image: modImage(s, i),
      slug: slugOf(s, i.uniqueName, i.name),
      tradable: true,
      isPrime: !!i.isPrime,
      group:
        i.category === 'Fish'
          ? 'Fish'
          : /^(Primary|Secondary|Melee)$/.test(i.category)
            ? 'Weapons'
            : /Ayatan/.test(i.name)
              ? 'Ayatan'
              : 'Other'
    }
  }
  return meta
}

export function buildResourceCatalog(s: Sources): ResourceMeta[] {
  const out: ResourceMeta[] = []
  for (const i of Object.values(s.catalog.items)) {
    if (i.category !== 'Resources' && i.category !== 'Misc') continue
    // only what the wiki lists as a resource (no gear, adapters, Captura, keys, boosters...)
    const wiki = WIKI_RESOURCES[i.uniqueName]
    if (!wiki) continue
    out.push({
      uniqueName: i.uniqueName,
      name: i.name,
      image: s.image(i.uniqueName),
      // some pictures 404; the wiki has its own
      imageFallback: wiki[1]
        ? `https://wiki.warframe.com/images/${encodeURIComponent(wiki[1])}`
        : undefined,
      type: wiki[0],
      description: i.description,
      drops: s
        .drops(i.name)
        .map((d) => ({
          location: d.location,
          chance: d.chance,
          amount: d.amount ? String(d.amount) : undefined
        }))
        .sort((a, b) => b.chance - a.chance)
    })
  }
  return out
}

export function buildModDetail(s: Sources, uniqueName: string): ModDetail | null {
  const m = s.catalog.items[uniqueName]
  if (!m || (m.category !== 'Mods' && m.category !== 'Arcanes')) return null
  const isArcane = m.category === 'Arcanes'
  const maxRank = isArcane ? arcaneRank(m) : (m.fusionLimit ?? 0)

  // keep the best-chance drop per location, most likely first
  const byLocation = new Map<string, number>()
  for (const d of s.drops(m.name))
    byLocation.set(d.location, Math.max(byLocation.get(d.location) ?? 0, d.chance))
  const drops: ModDetail['drops'] = [...byLocation.entries()]
    .map(([location, chance]) => ({ location, chance }))
    .sort((a, b) => b.chance - a.chance)
    .slice(0, 20)
  // vendors the drop data doesn't list: syndicate shops and Baro Ki'Teer (both from the wiki)
  const shopped = new Set<string>()
  const addShop = (syndicate: string, cost: number, rank: number, currency = 'standing'): void => {
    const location = `${syndicate} shop`
    if (shopped.has(location)) return
    shopped.add(location)
    drops.push({
      location,
      chance: 0,
      note: `rank ${rank}, ${cost.toLocaleString('en-US')} ${currency}`
    })
  }
  for (const [syndicate, list] of Object.entries(s.shops?.() ?? {}))
    for (const w of list)
      if (w.name === m.name && w.cost !== undefined && w.rank !== undefined)
        addShop(syndicate, w.cost, w.rank)
  for (const [syndicate, wares] of Object.entries(s.wares?.() ?? {}))
    for (const [name, , cost, rank, , currency] of wares)
      if (name === m.name) addShop(syndicate, cost, rank, currency)
  const baro = baroByName().get(m.name.toLowerCase())
  if (baro)
    drops.push({
      location: "Baro Ki'Teer (Void Trader)",
      chance: 0,
      ducats: baro[0],
      credits: baro[1]
    })

  const stats = s.modStats?.[uniqueName] ?? (isArcane ? m.levelStats : undefined) ?? []
  return {
    name: m.name,
    image: modImage(s, m),
    kind: isArcane ? 'arcane' : 'mod',
    modType: m.compatName ? m.compatName.charAt(0) + m.compatName.slice(1).toLowerCase() : m.type,
    rarity: m.rarity,
    drainMin: m.baseDrain,
    drainMax: m.baseDrain != null ? m.baseDrain + maxRank : undefined,
    polarity: m.polarity,
    maxRank,
    slug: isTradable(s, m) ? slugOf(s, m.uniqueName, m.name) : undefined,
    wikiUrl: s.wiki?.mods[uniqueName]?.link,
    // strip the game's inline colour tags, e.g. "+45% <DT_ELECTRICITY_COLOR>Electricity"
    levelStats: stats.map((r) =>
      r.map((x) =>
        x
          .replace(/<[^>]*>/g, '')
          .replace(/\s+/g, ' ')
          .trim()
      )
    ),
    drops
  }
}

const sentence = (x?: string): string | undefined =>
  x ? x.charAt(0) + x.slice(1).toLowerCase() : undefined
const clean = (x: string): string =>
  x
    .replace(/<[^>]*>/g, '')
    .replace(/\|[A-Z_]+\|/g, 'X')
    .trim()

function mapComponents(s: Sources, name: string, item: CatalogItem): WarframeDetail['components'] {
  // alphabetical like the old item data
  return [...(item.components ?? [])]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => {
      const isPart = c.tradable && c.name !== 'Blueprint'
      const full = `${name} ${c.name}${isPart ? ' Blueprint' : ''}`
      // drop tables name the part ("Saryn Prime Chassis Blueprint") or the plain blueprint ("<item>
      // Blueprint"); resources (Orokin Cell, Neurodes) drop nearly everywhere: no list, as before
      const key = c.tradable
        ? full
        : c.name === 'Blueprint'
          ? `${name} Blueprint`
          : /\/Recipes\//.test(c.uniqueName)
            ? `${name} ${c.name} Blueprint` // a crafted part that drops as its blueprint
            : null
      // one row per relic: prefer the Intact chance, else the best listed
      const byRelic = new Map<string, number>()
      for (const d of key ? s.drops(key) : []) {
        const base = d.location.replace(/\s*\((Exceptional|Flawless|Radiant)\)$/, '')
        const intact = base === d.location
        if (!byRelic.has(base) || intact) byRelic.set(base, d.chance)
      }
      return {
        uniqueName: c.uniqueName,
        name: c.tradable ? full : c.name,
        image: s.image(c.uniqueName),
        itemCount: c.itemCount,
        tradable: c.tradable,
        ducats: c.ducats,
        slug: c.tradable ? full.toLowerCase().replace(/\s+/g, '_') : undefined,
        drops: [...byRelic]
          .map(([location, chance]) => ({ location, chance }))
          .sort((a, b) => b.chance - a.chance)
      }
    })
}

export function buildWarframeDetail(s: Sources, uniqueName: string): WarframeDetail | null {
  const f = s.catalog.items[uniqueName]
  if (!f || f.category !== 'Warframes') return null
  const w = s.wiki?.frames[uniqueName]
  return {
    uniqueName,
    name: f.name,
    description: f.description,
    image: s.image(uniqueName),
    wikiUrl: w?.link,
    setSlug: /Prime$/.test(f.name) ? `${f.name.toLowerCase().replace(/\s+/g, '_')}_set` : undefined,
    stats: {
      health: f.health,
      shield: f.shield,
      armor: f.armor,
      power: f.power,
      sprint: f.sprintSpeed
    },
    polarities: w?.polarities ?? [],
    aura: w?.aura,
    passive: f.passiveDescription ? clean(f.passiveDescription) : undefined,
    abilities: (f.abilities ?? []).map((a) => ({
      name: a.name,
      description: clean(a.description),
      image: s.image(a.uniqueName)
    })),
    components: mapComponents(s, f.name, f)
  }
}

export function buildItemDetail(s: Sources, uniqueName: string): ItemDetail | null {
  const w = s.catalog.items[uniqueName]
  if (!w || !WEAPON_CATS.has(w.category)) return buildWarframeDetail(s, uniqueName)
  const wk = s.wiki?.weapons[uniqueName]
  return {
    uniqueName,
    name: w.name,
    description: w.description,
    image: s.image(uniqueName),
    wikiUrl: wk?.link,
    stats: {},
    polarities: wk?.polarities ?? [],
    abilities: [],
    components: mapComponents(s, w.name, w),
    weapon: {
      type: wk?.kind ?? w.type ?? w.category,
      mr: w.masteryReq,
      exilus: wk?.exilus,
      magazine: w.magazineSize,
      reload: w.reloadTime,
      trigger: sentence(w.trigger),
      noise: sentence(w.noise),
      accuracy: w.accuracy,
      multishot: w.multishot,
      buildPrice: w.buildPrice,
      buildTime: w.buildTime,
      // wiki attacks give one mode each; the catalog's single damage set is the fallback
      modes: attackModes(wk?.attacks, {
        crit: w.criticalChance != null ? w.criticalChance * 100 : undefined,
        critMult: w.criticalMultiplier,
        status: w.procChance != null ? w.procChance * 100 : undefined,
        fireRate: w.fireRate,
        damage: w.damage
      })
    }
  }
}
