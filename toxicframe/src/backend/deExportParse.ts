/* eslint-disable @typescript-eslint/no-explicit-any */
// Pure parsing and merging of DE's Public Export. browse.wf's files lag behind the game, so what
// they lack (newest Prime frames, weapons, parts and relics) is filled in from here.
import { buildModStats, clean, type ModStats } from './modStatsParse.ts'
import type { WikiData } from './wikiLuaParse.ts'

export interface DeRelic {
  id: string // the Intact (Bronze) unique name
  tier: string
  name: string
  rewards: { path: string; rarity: string; count: number }[]
}
export interface DeExport {
  stamp: number // download time: changes when the data does, so derived data rebuilds
  stats: ModStats
  relics: DeRelic[]
  frames: Record<string, any>
  weapons: Record<string, any>
  resources: Record<string, any>
  recipes: Record<string, any>
  pictures: Record<string, string> // unique name -> picture path on DE's server (see dePicture)
}
export const EMPTY_DE: DeExport = {
  stamp: 0,
  stats: {},
  relics: [],
  frames: {},
  weapons: {},
  resources: {},
  recipes: {},
  pictures: {}
}

// DE serves every item picture (the path keeps its "!00_<hash>" part)
export const dePicture = (path: string | undefined): string | undefined =>
  path && `https://content.warframe.com/PublicExport${path}`

const plain = (p: string): string => p.replace(/^\/Lotus\/StoreItems\//, '/Lotus/')
const KEYS = {
  frames: [
    'name',
    'description',
    'health',
    'shield',
    'armor',
    'power',
    'sprintSpeed',
    'masteryReq',
    'productCategory',
    'passiveDescription',
    'abilities',
    'maxLevelCap'
  ],
  weapons: [
    'name',
    'description',
    'criticalChance',
    'criticalMultiplier',
    'procChance',
    'fireRate',
    'magazineSize',
    'reloadTime',
    'trigger',
    'noise',
    'accuracy',
    'multishot',
    'damagePerShot',
    'masteryReq',
    'productCategory',
    'slot',
    'maxLevelCap',
    'primeSellingPrice',
    'tradable'
  ],
  resources: ['name', 'primeSellingPrice', 'parentName', 'productCategory', 'tradable'],
  recipes: ['resultType', 'buildPrice', 'buildTime', 'ingredients', 'primeSellingPrice', 'tradable']
}

// the files hold more lists (abilities, Railjack weapons): read only the named one
function list(json: string | undefined, key: string): any[] {
  if (!json) return []
  const l = (JSON.parse(clean(json)) as Record<string, unknown>)[key]
  return Array.isArray(l) ? l : []
}
function slim(items: any[], keys: string[]): Record<string, any> {
  const out: Record<string, any> = {}
  for (const e of items) {
    if (typeof e?.uniqueName !== 'string') continue
    const o: Record<string, any> = {}
    for (const k of keys) if (e[k] !== undefined) o[k] = e[k]
    out[plain(e.uniqueName)] = o
  }
  return out
}

export function buildDeExport(
  f: Record<
    'upgrades' | 'arcanes' | 'warframes' | 'weapons' | 'recipes' | 'resources' | 'manifest',
    string | undefined
  >,
  stamp = Date.now()
): DeExport {
  const relics: DeRelic[] = []
  for (const e of list(f.arcanes, 'ExportRelicArcane')) {
    // only the Intact entry: the refined ones share its rewards
    const m = /^(\w+) (.+) Relic$/.exec(e?.name ?? '')
    if (!m || !/Bronze$/.test(e.uniqueName) || !Array.isArray(e.relicRewards)) continue
    relics.push({
      id: plain(e.uniqueName),
      tier: m[1],
      name: m[2],
      rewards: e.relicRewards
        .filter((r: any) => typeof r?.rewardName === 'string')
        .map((r: any) => ({
          path: plain(r.rewardName),
          rarity: String(r.rarity ?? '').toLowerCase(),
          count: r.itemCount ?? 1
        }))
    })
  }
  const frames = slim(list(f.warframes, 'ExportWarframes'), KEYS.frames)
  const weapons = slim(list(f.weapons, 'ExportWeapons'), KEYS.weapons)
  const resources = slim(list(f.resources, 'ExportResources'), KEYS.resources)
  // recipes that build a frame, a weapon or a part: the rest would only add size
  const known = (p: unknown): boolean =>
    typeof p === 'string' &&
    !!(frames[plain(p)] || weapons[plain(p)] || (resources[plain(p)] && p.includes('/Recipes/')))
  const recipes = Object.fromEntries(
    Object.entries(slim(list(f.recipes, 'ExportRecipes'), KEYS.recipes)).filter(([, v]) =>
      known(v.resultType)
    )
  )
  const pictures: Record<string, string> = {}
  for (const e of list(f.manifest, 'Manifest'))
    if (typeof e?.uniqueName === 'string' && typeof e.textureLocation === 'string')
      pictures[plain(e.uniqueName)] = e.textureLocation
  return {
    stamp,
    stats: f.upgrades ? buildModStats(f.upgrades, f.arcanes) : {},
    relics,
    frames,
    weapons,
    resources,
    recipes,
    pictures
  }
}

// Entries DE has and the base lacks, as a new object (the base is not changed)
export const fillMissing = (
  base: Record<string, any> | undefined,
  extra: Record<string, any>,
  fix: (key: string, v: any) => any = (_, v) => v
): Record<string, any> => {
  const out = { ...base }
  for (const [k, v] of Object.entries(extra)) if (!out[k]) out[k] = fix(k, v)
  return out
}

// browse.wf's files keep names in a dictionary: give DE's plain English texts dictionary keys so
// the catalog builder can treat both alike.
export function mergeDeCatalog(
  exports: Record<string, any>,
  dict: Record<string, string>,
  de: DeExport
): { exports: Record<string, any>; dict: Record<string, string> } {
  const d = { ...dict }
  const t = (text: unknown, tag: string, k: string): string | undefined => {
    if (typeof text !== 'string' || !text) return undefined
    d[`de:${tag}:${k}`] = text
    return `de:${tag}:${k}`
  }
  const texts = (k: string, v: any): any => ({
    ...v,
    name: t(v.name, 'n', k),
    description: t(v.description, 'd', k),
    passiveDescription: t(v.passiveDescription, 'p', k),
    abilities: Array.isArray(v.abilities)
      ? v.abilities.map((a: any, i: number) => ({
          uniqueName: a.abilityUniqueName,
          name: t(a.abilityName, `an${i}`, k),
          description: t(a.description, `ad${i}`, k)
        }))
      : undefined
  })
  return {
    exports: {
      ...exports,
      ExportWarframes: fillMissing(exports.ExportWarframes, de.frames, texts),
      ExportWeapons: fillMissing(exports.ExportWeapons, de.weapons, texts),
      ExportResources: fillMissing(exports.ExportResources, de.resources, texts),
      ExportRecipes: fillMissing(exports.ExportRecipes, de.recipes)
    },
    dict: d
  }
}

// wiki mod Type -> the export's `type` (+ compatName where the catalog reads it)
const WIKI_TYPE: Record<string, { type: string; compatName?: string }> = {
  Warframe: { type: 'WARFRAME' },
  Aura: { type: 'AURA' },
  Rifle: { type: 'PRIMARY' },
  'Assault Rifle': { type: 'PRIMARY' },
  Sniper: { type: 'PRIMARY' },
  Primary: { type: 'PRIMARY' },
  Shotgun: { type: 'PRIMARY', compatName: 'Shotgun' },
  Pistol: { type: 'SECONDARY' },
  Melee: { type: 'MELEE' },
  Parazon: { type: 'PARAZON' },
  Archgun: { type: 'ARCH-GUN' },
  Archwing: { type: 'ARCHWING' },
  Archmelee: { type: 'ARCH-MELEE' },
  Companion: { type: 'SENTINEL' },
  Sentinel: { type: 'SENTINEL' }
}

// wiki entries that are no gettable mod: tutorial tiers, fusers, stance trees (named differently
// in the export), UI and test paths
const NOT_MOD =
  /^$|Beginner|Intermediate|Expert$|Fusers|MeleeTree|^\/Lotus\/(Interface|Language|Animations)\//

// Mods DE's export lacks (e.g. Cold Front) come from the wiki, shaped like export entries.
// Needs the exports in the catalog's shape (names as dictionary keys).
export function mergeWikiMods(
  exports: Record<string, any>,
  dict: Record<string, string>,
  mods: WikiData['mods']
): { exports: Record<string, any>; dict: Record<string, string> } {
  const d = { ...dict }
  const known = (u: string): boolean =>
    ['ExportUpgrades', 'ExportAvionics', 'ExportFocusUpgrades', 'ExportArcanes'].some(
      (f) => exports[f]?.[u] || exports[f]?.[`/Lotus/StoreItems/${u.slice(7)}`]
    )
  const up: Record<string, any> = { ...exports.ExportUpgrades }
  for (const [u, w] of Object.entries(mods)) {
    // a real mod has a name, a drain and a rank; set headers, arcanes and antiques do not
    if (up[u] || known(u) || !w.name || w.baseDrain === undefined || w.maxRank === undefined)
      continue
    if (w.type === 'Set' || NOT_MOD.test(u)) continue
    d[`wiki:n:${u}`] = w.name
    if (w.description) d[`wiki:d:${u}`] = w.description
    const t = (w.type && WIKI_TYPE[w.type]) || (w.augment ? WIKI_TYPE.Warframe : undefined)
    up[u] = {
      name: `wiki:n:${u}`,
      ...(w.description && { description: `wiki:d:${u}` }),
      ...(t ?? { type: '---', compatName: w.type }),
      ...(w.rarity && { rarity: w.rarity.toUpperCase() }),
      ...(w.polarity && { polarity: w.polarity }), // catalog spelling already
      baseDrain: w.baseDrain,
      fusionLimit: w.maxRank,
      tradable: w.tradable === true
    }
  }
  return { exports: { ...exports, ExportUpgrades: up }, dict: d }
}
