/* eslint-disable @typescript-eslint/no-explicit-any */
// Item catalog built from the browse.wf export files (credit: https://browse.wf). Pure: no fs, no net.
// Category names, polarity/rarity spelling and mod types follow @wfcd/items so consumers can switch over.
export interface CatalogComponent {
  uniqueName: string
  name: string
  itemCount: number
  tradable: boolean
  ducats?: number
}
export interface CatalogItem {
  uniqueName: string
  name: string
  category: string
  productCategory?: string
  type?: string
  description?: string
  masteryReq?: number
  maxLevelCap?: number
  masterable?: boolean
  isPrime?: boolean
  tradable?: boolean
  buildPrice?: number
  buildTime?: number
  components?: CatalogComponent[]
  rarity?: string
  polarity?: string
  baseDrain?: number
  fusionLimit?: number
  compatName?: string
  levelStats?: string[][]
  health?: number
  shield?: number
  armor?: number
  power?: number
  sprintSpeed?: number
  passiveDescription?: string
  abilities?: { uniqueName: string; name: string; description: string }[]
  criticalChance?: number
  criticalMultiplier?: number
  procChance?: number
  fireRate?: number
  magazineSize?: number
  reloadTime?: number
  trigger?: string
  noise?: string
  accuracy?: number
  multishot?: number
  damage?: Record<string, number> // per shot by damage type, from damagePerShot
}
export interface Catalog {
  items: Record<string, CatalogItem>
}

const POLARITY: Record<string, string> = {
  AP_ATTACK: 'madurai',
  AP_DEFENSE: 'vazarin',
  AP_TACTIC: 'naramon',
  AP_WARD: 'unairu',
  AP_POWER: 'zenurik',
  AP_UMBRA: 'umbra',
  AP_PRECEPT: 'penjaga',
  AP_ANY: 'any',
  AP_UNIVERSAL: 'universal'
}
const MOD_TYPE: Record<string, string> = {
  PRIMARY: 'Primary Mod',
  SECONDARY: 'Secondary Mod',
  MELEE: 'Melee Mod',
  WARFRAME: 'Warframe Mod',
  STANCE: 'Stance Mod',
  AURA: 'Aura Mod',
  PARAZON: 'Parazon Mod',
  SENTINEL: 'Sentinel Mod',
  KAVAT: 'Kavat Mod',
  KUBROW: 'Kubrow Mod',
  'ARCH-GUN': 'Arch-Gun Mod',
  ARCHWING: 'Archwing Mod',
  'ARCH-MELEE': 'Arch-Melee Mod'
}
const WEAPON_CATEGORY: Record<string, string> = {
  LongGuns: 'Primary',
  Pistols: 'Secondary',
  Melee: 'Melee',
  SpaceGuns: 'Arch-Gun',
  SpaceMelee: 'Arch-Melee'
}
// weapons without these product categories (sentinel guns, amps) sort by slot like @wfcd does
const SLOT_CATEGORY: Record<number, string> = { 0: 'Secondary', 1: 'Primary', 5: 'Melee' }
// @wfcd spelling of the mod kind: shotguns and companions get their own, '---' mods use the compat name
function modType(v: any): string | undefined {
  if (v.type === 'PRIMARY' && v.compatName === 'Shotgun') return 'Shotgun Mod'
  if (
    /^(SENTINEL|KAVAT|KUBROW|HELMINTH CHARGER)$/.test(v.type) ||
    (v.compatName === 'Claws' && v.type === 'MELEE')
  )
    return 'Companion Mod'
  if (v.type === 'AURA') return 'Warframe Mod'
  if (v.type === '---')
    return v.compatName && v.compatName !== 'ANY' ? `${v.compatName} Mod` : undefined
  return v.type ? MOD_TYPE[v.type] : 'Railjack Mod'
}
// order of the damagePerShot array in the exports
const DAMAGE_TYPES = [
  'impact',
  'puncture',
  'slash',
  'heat',
  'cold',
  'electricity',
  'toxin',
  'blast',
  'radiation',
  'gas',
  'magnetic',
  'viral',
  'corrosive',
  'void',
  'tau',
  'cinematic',
  'shieldDrain',
  'healthDrain',
  'energyDrain',
  'true'
]
function damageOf(v: any): Record<string, number> | undefined {
  if (!Array.isArray(v.damagePerShot)) return undefined
  const out: Record<string, number> = {}
  v.damagePerShot.forEach((n: unknown, i: number) => {
    if (typeof n === 'number' && n > 0 && DAMAGE_TYPES[i])
      out[DAMAGE_TYPES[i]] = Math.round(n * 100) / 100
  })
  return Object.keys(out).length ? out : undefined
}
const cap = (s?: string): string | undefined =>
  s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : undefined
const plain = (p: string): string => p.replace(/^\/Lotus\/StoreItems\//, '/Lotus/')
const num = (v: any): number | undefined => (typeof v === 'number' ? v : undefined)
const str = (v: any): string | undefined => (typeof v === 'string' && v ? v : undefined)

export function buildCatalog(exports: Record<string, any>, dict: Record<string, string>): Catalog {
  const ex = (n: string): Record<string, any> => exports[n] ?? {}
  const text = (k?: string): string | undefined => (k ? (dict[k] ?? undefined) : undefined)
  const name = (k?: string): string | undefined => text(k)?.replace(/\s+/g, ' ').trim() || undefined
  const items: Record<string, CatalogItem> = {}

  // recipe whose result is the item (blueprints), by result path
  const recipeOf: Record<string, [string, any]> = {}
  // two blueprints can build one item (Brakk: a parts recipe + a bulk-resource one): the one built
  // from weapon/frame parts (items under /Recipes/) is the real one; on a tie the later one wins
  const recipes = Object.entries<any>(ex('ExportRecipes'))
  const partCount = (v: any): number =>
    (v.ingredients ?? []).filter((i: any) => /\/Recipes\//.test(i.ItemType)).length
  for (const [k, v] of recipes) {
    if (!v?.resultType) continue
    const old = recipeOf[plain(v.resultType)]
    if (!old || partCount(v) >= partCount(old[1])) recipeOf[plain(v.resultType)] = [plain(k), v]
  }
  // every named thing a recipe ingredient can be
  const named: Record<string, any> = {}
  for (const f of [
    'ExportResources',
    'ExportGear',
    'ExportWarframes',
    'ExportWeapons',
    'ExportSentinels'
  ])
    for (const [k, v] of Object.entries<any>(ex(f))) named[plain(k)] = v

  function components(itemName: string, uniqueName: string): Partial<CatalogItem> {
    const rec = recipeOf[uniqueName]
    if (!rec) return {}
    const [bpPath, bp] = rec
    const list: CatalogComponent[] = [
      {
        uniqueName: bpPath,
        name: 'Blueprint',
        itemCount: 1,
        tradable: !!bp.tradable,
        ...(num(bp.primeSellingPrice) !== undefined ? { ducats: bp.primeSellingPrice } : {})
      }
    ]
    for (const ing of bp.ingredients ?? []) {
      const p = plain(ing.ItemType)
      const part = recipeOf[p]
      const ownName = name(named[p]?.name)
      if (!ownName) continue
      // a crafted part is named after its item ("Mag Prime Chassis" -> "Chassis")
      // ("<ARCHWING> Kaszas" has the part "Kaszas Blade": compare without the tag)
      const base = itemName.replace(/^<[^>]*>\s*/, '') + ' '
      const partName = ownName.startsWith(base) ? ownName.slice(base.length) : ownName
      // an ingredient that is a whole weapon (dual sets) is not a tradable part
      const whole = !!(
        ex('ExportWeapons')[p] ||
        ex('ExportWarframes')[p] ||
        ex('ExportSentinels')[p]
      )
      const ducats = whole
        ? undefined
        : (num(part?.[1].primeSellingPrice) ?? num(named[p]?.primeSellingPrice))
      // prime parts drop from relics (no recipe): tradable when they have a ducat value
      list.push({
        uniqueName: p,
        name: partName,
        itemCount: ing.ItemCount ?? 1,
        tradable: part ? !whole && !!part[1].tradable : ducats !== undefined,
        ...(ducats !== undefined ? { ducats } : {})
      })
    }
    return { buildPrice: num(bp.buildPrice), buildTime: num(bp.buildTime), components: list }
  }

  function add(
    uniqueName: string,
    v: any,
    category: string,
    extra: Partial<CatalogItem> = {}
  ): void {
    const n = name(v.name)
    if (!n) return
    // isPrime: "Prime"/"Primed" as a word in the name; masterable: set by the caller for things with mastery XP
    const item: CatalogItem = {
      uniqueName,
      name: n,
      category,
      productCategory: str(v.productCategory),
      description: text(v.description),
      masteryReq: num(v.masteryReq) ?? (extra.masterable ? 0 : undefined),
      isPrime: /\bPrimed?\b/.test(n),
      tradable: !!v.tradable,
      ...extra
    }
    for (const k of Object.keys(item)) if ((item as any)[k] === undefined) delete (item as any)[k]
    items[uniqueName] = item
  }

  const frameStats = (v: any): Partial<CatalogItem> => ({
    health: num(v.health),
    shield: num(v.shield),
    armor: num(v.armor),
    power: num(v.power),
    sprintSpeed: num(v.sprintSpeed),
    maxLevelCap: num(v.maxLevelCap),
    passiveDescription: text(v.passiveDescription),
    abilities: Array.isArray(v.abilities)
      ? v.abilities.map((a: any) => ({
          uniqueName: a.uniqueName,
          name: name(a.name) ?? '',
          description: text(a.description) ?? ''
        }))
      : undefined
  })

  for (const [k, v] of Object.entries<any>(ex('ExportWarframes'))) {
    const u = plain(k)
    const category = v.productCategory === 'SpaceSuits' ? 'Archwing' : 'Warframes'
    add(u, v, category, {
      masterable: true,
      ...frameStats(v),
      ...components(name(v.name) ?? '', u)
    })
  }
  for (const [k, v] of Object.entries<any>(ex('ExportSentinels'))) {
    const u = plain(k)
    const category = v.productCategory === 'Sentinels' ? 'Sentinels' : 'Pets'
    add(u, v, category, {
      masterable: v.productCategory !== 'SpecialItems', // Khora's kavat is not mastery-tracked
      ...frameStats(v),
      ...components(name(v.name) ?? '', u)
    })
  }
  for (const [k, v] of Object.entries<any>(ex('ExportWeapons'))) {
    const u = plain(k)
    // masterable: a real weapon (has a slot), not a part, exalted weapon or special item
    const real = typeof v.slot === 'number' && v.productCategory !== 'SpecialItems'
    // modular parts that carry mastery of their own (zaw tips, kitgun chambers, hound/moa heads, K-drive decks)
    const partMastery = /\/Tips?\/|PetPartHead|MoaPetHead|Deck$|\/SUModular\w+\/Barrel\//.test(u)
    const category = !real
      ? /\/ModularMelee/.test(u)
        ? 'Melee'
        : /PetParts|MoaPets/.test(u)
          ? 'Pets'
          : 'Misc'
      : (WEAPON_CATEGORY[v.productCategory] ?? SLOT_CATEGORY[v.slot] ?? 'Misc')
    add(u, v, category, {
      masterable: (real && category !== 'Misc') || partMastery,
      criticalChance: num(v.criticalChance),
      criticalMultiplier: num(v.criticalMultiplier),
      procChance: num(v.procChance),
      fireRate: num(v.fireRate),
      magazineSize: num(v.magazineSize),
      reloadTime: num(v.reloadTime),
      trigger: str(v.trigger),
      noise: str(v.noise),
      accuracy: num(v.accuracy),
      maxLevelCap: num(v.maxLevelCap), // Kuva/Tenet/Coda weapons rank to 40
      multishot: num(v.multishot),
      damage: damageOf(v),
      ...components(name(v.name) ?? '', u)
    })
  }
  // Railjack avionics and focus upgrades are mods players own too, but live in their own exports
  // (no `type`, so avionics fall to 'Railjack Mod'). Set-bonus headers (ExportModSet) have no name.
  const modFiles: [string, string | undefined][] = [
    ['ExportUpgrades', undefined],
    ['ExportAvionics', undefined],
    ['ExportFocusUpgrades', 'Focus Way']
  ]
  for (const [file, kind] of modFiles)
    for (const [k, v] of Object.entries<any>(ex(file))) {
      if (file !== 'ExportUpgrades' && items[plain(k)]) continue
      add(plain(k), v, 'Mods', {
        type: kind ?? modType(v),
        rarity: cap(v.rarity),
        polarity: POLARITY[v.polarity] ?? v.polarity,
        baseDrain: num(v.baseDrain),
        fusionLimit: num(v.fusionLimit),
        compatName: str(v.compatName)
      })
    }
  const line = (n: any): string => {
    if (typeof n === 'string') return n
    const t = (text(n?.tag) ?? '').replace(/\|(\w+)\|/g, (_, key) =>
      n.sub?.[key] === undefined ? '' : line(n.sub[key])
    )
    return t.replace(/\s+/g, ' ').trim()
  }
  for (const [k, v] of Object.entries<any>(ex('ExportArcanes'))) {
    add(plain(k), v, 'Arcanes', {
      tradable: true, // not in the export; every arcane can be traded
      rarity: cap(v.rarity),
      fusionLimit: num(v.fusionLimit),
      levelStats: Array.isArray(v.levelStats)
        ? v.levelStats.map((r: any[]) => r.map(line))
        : undefined
    })
  }
  for (const [k, v] of Object.entries<any>(ex('ExportResources'))) {
    const u = plain(k)
    if (items[u] || v.productCategory === 'ShipDecorations' || /\/Projections\//.test(u)) continue
    const category = /\/Fish\//.test(u)
      ? 'Fish'
      : /ComponentItem$/.test(v.parentName ?? '') || /\/Recipes\//.test(u)
        ? 'Components'
        : v.productCategory === 'MiscItems'
          ? 'Resources'
          : 'Misc'
    add(u, v, category, components(name(v.name) ?? '', u))
  }
  for (const [k, v] of Object.entries<any>(ex('ExportGear'))) {
    const u = plain(k)
    if (!items[u]) add(u, v, 'Gear')
  }
  return { items }
}
