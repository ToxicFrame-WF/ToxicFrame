/* eslint-disable @typescript-eslint/no-explicit-any */
// Relic list from the browse.wf export files (credit: https://browse.wf). Pure: no fs, no net.
export const STATES = ['Intact', 'Exceptional', 'Flawless', 'Radiant'] as const
// DE's fixed odds per refinement; used when the drop tables are not there
const ODDS: Record<string, number[]> = {
  Common: [25.33, 23.33, 20, 16.67],
  Uncommon: [11, 13, 17, 20],
  Rare: [2, 4, 6, 10]
}

export interface RelicBase {
  id: string // the Intact entry's game path (what settings and the inventory match on)
  tier: string
  name: string
  vaulted: boolean
  icon?: string
  // result: what a blueprint builds; resultName: its name when the catalog lacks it (cosmetics)
  rewards: {
    path: string
    result?: string
    resultName?: string
    tradable?: boolean
    count: number
    rarity: string
  }[]
}

const plain = (p: string): string => p.replace(/^\/Lotus\/StoreItems\//, '/Lotus/')
const cap = (s?: string): string =>
  s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : 'Unknown'

// What a blueprint builds, so it can be named "<result> Blueprint" when the catalog lacks it
function built(
  path: string,
  recipes: Record<string, any>,
  nameOf: (path: string) => string | undefined
): { result?: string; resultName?: string; tradable?: boolean } {
  const r = recipes[path]?.resultType
  return typeof r === 'string'
    ? { result: plain(r), resultName: nameOf(plain(r)), tradable: !!recipes[path].tradable }
    : {}
}

export function buildRelicBase(
  relics: Record<string, any>,
  rewards: Record<string, any>,
  recipes: Record<string, any> = {},
  nameOf: (path: string) => string | undefined = () => undefined
): RelicBase[] {
  const out = new Map<string, RelicBase>()
  for (const [path, v] of Object.entries<any>(relics)) {
    if (!v?.era || !v.category) continue
    // Intact is the base entry (bronze); a relic with no refinements (Requiem Eterna) has only it
    if (v.quality !== 'VPQ_BRONZE') continue
    const manifest = rewards[v.rewardManifest]
    const list: RelicBase['rewards'] = []
    for (const e of Array.isArray(manifest) ? manifest.flat() : [])
      if (typeof e?.type === 'string') {
        const path = plain(e.type)
        list.push({
          path,
          ...built(path, recipes, nameOf),
          count: e.itemCount ?? 1,
          rarity: cap(e.rarity)
        })
      }
    out.set(`${v.era} ${v.category}`, {
      id: path,
      tier: v.era,
      name: v.category,
      // Requiem relics were marked vaulted by mistake: they are still sold by Palladino
      vaulted: Boolean(v.vaultedAt) && v.era !== 'Requiem',
      icon: typeof v.icon === 'string' ? v.icon : undefined,
      rewards: list
    })
  }
  return [...out.values()].sort(
    (a, b) => a.tier.localeCompare(b.tier) || a.name.localeCompare(b.name)
  )
}

// Relics DE's export has but browse.wf's lacks (newest releases); browse.wf's entry wins
export function addDeRelics(
  base: RelicBase[],
  de: {
    id: string
    tier: string
    name: string
    rewards: { path: string; rarity: string; count: number }[]
  }[],
  recipes: Record<string, any> = {},
  nameOf: (path: string) => string | undefined = () => undefined
): RelicBase[] {
  const have = new Set(base.map((r) => `${r.tier} ${r.name}`))
  const extra: RelicBase[] = []
  for (const r of de) {
    if (have.has(`${r.tier} ${r.name}`)) continue
    have.add(`${r.tier} ${r.name}`)
    extra.push({
      id: r.id,
      tier: r.tier,
      name: r.name,
      vaulted: false, // loadRelics decides from the drop tables
      rewards: r.rewards.map((w) => ({
        path: w.path,
        ...built(w.path, recipes, nameOf),
        count: w.count,
        rarity: cap(w.rarity)
      }))
    })
  }
  return [...base, ...extra].sort(
    (a, b) => a.tier.localeCompare(b.tier) || a.name.localeCompare(b.name)
  )
}

// "<ARCHWING> Odonata Prime Blueprint" -> without the tag
export const rewardName = (name: string, count: number): string => {
  const n = name.replace(/^<[^>]*>\s*/, '')
  return count > 1 ? `${count}X ${n}` : n
}

// Chance in % per refinement: the drop tables' exact number, else DE's fixed odds for the rarity.
export function chancesFor(
  name: string,
  rarity: string,
  byState?: Record<string, { name: string; chance: number }[]>
): Record<string, number> {
  const chances: Record<string, number> = {}
  STATES.forEach((s, i) => {
    // relics without refinements (Requiem) list one table for every state
    const hit = (byState?.[s] ?? byState?.Intact)?.find((r) => r.name === name)
    chances[s] = hit?.chance ?? ODDS[rarity]?.[i] ?? 0
  })
  return chances
}

// Syndicate tag in ExportSyndicates -> the name the shop screen looks it up by
export const SHOP_KEYS: Record<string, string> = {
  SteelMeridianSyndicate: 'Steel Meridian',
  ArbitersSyndicate: 'Arbiters of Hexis',
  CephalonSudaSyndicate: 'Cephalon Suda',
  PerrinSyndicate: 'The Perrin Sequence',
  RedVeilSyndicate: 'Red Veil',
  NewLokaSyndicate: 'New Loka',
  CetusSyndicate: 'Ostron',
  QuillsSyndicate: 'The Quills',
  SolarisSyndicate: 'Solaris United',
  VoxSyndicate: 'Vox Solaris',
  VentKidsSyndicate: 'Ventkids',
  EntratiSyndicate: 'Entrati',
  NecraloidSyndicate: 'NecraLoid',
  ZarimanSyndicate: 'The Holdfasts',
  EntratiLabSyndicate: 'Cavia',
  HexSyndicate: 'The Hex',
  LibrarySyndicate: 'Cephalon Simaris',
  ConclaveSyndicate: 'Conclave',
  EventSyndicate: 'Operational Supply'
}
export interface ShopBase {
  path: string
  result?: string
  resultName?: string
  tradable?: boolean
  cost?: number // standing
  rank?: number
}
export function buildShopBase(
  syndicates: Record<string, any>,
  recipes: Record<string, any> = {},
  nameOf: (path: string) => string | undefined = () => undefined
): Record<string, ShopBase[]> {
  const out: Record<string, ShopBase[]> = {}
  for (const [tag, key] of Object.entries(SHOP_KEYS))
    out[key] = (Array.isArray(syndicates[tag]?.favours) ? syndicates[tag].favours : [])
      .filter((f: any) => typeof f?.storeItem === 'string')
      .map((f: any) => ({
        path: plain(f.storeItem),
        ...built(plain(f.storeItem), recipes, nameOf),
        cost: f.standingCost > 0 ? f.standingCost : undefined,
        rank: typeof f.requiredLevel === 'number' ? f.requiredLevel : undefined
      }))
  return out
}
