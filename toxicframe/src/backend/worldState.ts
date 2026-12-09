import { platform, readJson, writeJsonAtomic } from './platform/platform'
import { exportVersion, readExport } from './browseExports'
import { cachedLoad } from './cachedLoad'
import { shared } from './shared'
import { noteBuildLabel } from './wikiWares'
import {
  buildWorldState,
  conquestTexts,
  challengeName,
  parseIncursions,
  NO_NAMES,
  prettyPath,
  rollCycles,
  type Cycle,
  type Names,
  type WorldState
} from './worldMath'

export type { Cycle, Fissure, RewardEntry, StockItem, WorldState } from './worldMath'

// World state straight from DE's official feed (the one the game reads), with names from
// browse.wf's copy of the game data (ExportRegions for nodes and mission types, dict.en for
// texts). No third-party world-state service in between.
const FEED = 'https://api.warframe.com/cdn/worldState.php'
const UA = { 'User-Agent': 'ToxicFrame/0.1 (personal hobby tracker)' }

const MAX_AGE_MS = 60 * 1000
let cache: { at: number; data: WorldState } | null = null

/* eslint-disable @typescript-eslint/no-explicit-any */

// ---- browse.wf name data (node names, mission names, texts), built from the shared export files ----
const FACTION: Record<string, string> = {
  FC_GRINEER: 'Grineer',
  FC_CORPUS: 'Corpus',
  FC_INFESTATION: 'Infested',
  FC_OROKIN: 'Orokin',
  FC_MITW: 'The Murmur',
  FC_SENTIENT: 'Sentient',
  FC_SCALDRA: 'Scaldra',
  FC_TECHROT: 'Techrot',
  FC_DUVIRI: 'Duviri',
  FC_TENNO: 'Tenno'
}
const NAMES_FILE = 'worldstate-names-6.json' // derived from the shared export files, see browseExports
// the dictionary has mission names in capitals; title case matches MISSION_TYPES and reads better
const titleCase = (s = ''): string => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())

async function buildNames(): Promise<Names> {
  const [regions, dict] = await Promise.all([readExport('ExportRegions'), readExport('dict.en')])
  const nodes: Names['nodes'] = {}
  const missions: Record<string, string> = {}
  for (const [id, r] of Object.entries<any>(regions)) {
    const node = dict[r.name] ?? id
    const system = dict[r.systemName]?.replace(/ Proxima$/, '')
    nodes[id] = {
      value: system ? `${node} (${system})` : node,
      type: titleCase(dict[r.missionName]),
      enemy: FACTION[r.faction] ?? ''
    }
    if (r.missionType && dict[r.missionName])
      missions[r.missionType] ??= titleCase(dict[r.missionName])
  }
  // only the texts events use, not the whole 4 MB dictionary
  const keep: Record<string, string> = {}
  for (const [k, v] of Object.entries<string>(dict))
    if (/\/Lotus\/Language\/(G1Quests|Events|Alerts|Menu)\//.test(k)) keep[k] = v
  // extras (a failure only costs the nicer wording): every mission type's name, the in-game
  // text of bounty challenges, and the oracle dictionary with the Archimedea modifiers
  const [types, challengeList, osdict] = await Promise.all([
    readExport('ExportMissionTypes').catch(() => ({})),
    readExport('ExportChallenges').catch(() => ({})),
    // a failed dictionary fails the whole build, so the old names file is kept (not {} saved)
    platform()
      .fetch('https://oracle.browse.wf/dicts/en.json', { headers: UA })
      .then((r) => {
        if (!r.ok) throw new Error(`oracle dictionary returned ${r.status}`)
        return r.json()
      })
  ])
  for (const [mt, t] of Object.entries<any>(types))
    if (dict[t?.name]) missions[mt] ??= titleCase(dict[t.name])
  const challenges: Record<string, string> = {}
  for (const [path, c] of Object.entries<any>(challengeList)) {
    const text = dict[c?.description]?.split('\r\n').pop()
    if (text) challenges[path] = text.split('|COUNT|').join(String(c.requiredCount ?? ''))
  }
  const os = conquestTexts(osdict as Record<string, string>)
  return { nodes, missions, dict: keep, challenges, os }
}

// Rebuilt only when one of its export files changed (checked hourly). The saved file keeps its
// { key, data } shape; at and v are added. A failed oracle dictionary keeps the old file.
const NAMES_SOURCES = ['ExportRegions', 'dict.en', 'ExportMissionTypes', 'ExportChallenges']
let onDisk: { key: string; data: Names } | null = null
let builtKey = ''
const namesCache = cachedLoad<Names>({
  download: async () => {
    // a file that cannot be had counts as 'missing'; buildNames decides if it can live without it
    builtKey = (
      await Promise.all(NAMES_SOURCES.map((n) => exportVersion(n).catch(() => 'missing')))
    ).join('|')
    if (onDisk?.key === builtKey) return onDisk.data
    return buildNames()
  },
  readSaved: async () => {
    const s = await readJson<{ key: string; data: Names; at?: number; v?: number }>(
      platform().dataPath(NAMES_FILE)
    ).catch(() => null)
    // an empty dictionary (saved by an old build when the fetch failed) is rebuilt
    if (!s?.data || !Object.keys(s.data.os ?? {}).length) return null
    onDisk = { key: s.key, data: s.data }
    return { at: s.at ?? 0, v: s.v, data: s.data }
  },
  save: (s) => writeJsonAtomic(platform().dataPath(NAMES_FILE), { key: builtKey, ...s }),
  empty: NO_NAMES,
  maxAge: 60 * 60 * 1000
})
export const loadNames = namesCache.load

// browse.wf's "oracle" (credit: https://browse.wf): Zariman faction, every syndicate's bounties and
// invasion mission types. Plus the daily Steel Path incursions. Cached a few minutes.
const ORACLE = 'https://oracle.browse.wf/'
const INCURSIONS = 'https://browse.wf/sp-incursions.txt'
const SYNDICATES: Record<string, string> = {
  CetusSyndicate: 'Ostrons',
  SolarisSyndicate: 'Solaris United',
  EntratiSyndicate: 'Entrati',
  ZarimanSyndicate: 'The Holdfasts',
  EntratiLabSyndicate: 'Cavia',
  HexSyndicate: 'The Hex'
}
interface Oracle {
  zariman?: Cycle
  bounties?: WorldState['bounties']
  invasionTypes: Record<string, string[]> // invasion id -> mission types
  at: number // when it was downloaded, to tell a saved copy from a fresh one
  incursions?: WorldState['incursions']
}
const ORACLE_MAX_AGE = 5 * 60 * 1000
const ORACLE_FILE = 'worldstate-oracle-1.json'

async function getJson(url: string): Promise<any> {
  const res = await platform().fetch(url, { headers: { Accept: 'application/json', ...UA } })
  if (!res.ok) throw new Error(`${url} returned ${res.status}`)
  return res.json()
}

async function downloadOracle(): Promise<Oracle> {
  const n = await loadNames()
  const nodeName = (id: string): string => n.nodes[id]?.value ?? id
  const nodeType = (id: string): string => n.nodes[id]?.type ?? ''
  const challengeText = n.challenges ?? {}
  const data: Oracle = { invasionTypes: {}, at: Date.now() }
  const [bounty, invasions, incursions] = await Promise.allSettled([
    getJson(ORACLE + 'bounty-cycle'),
    getJson(ORACLE + 'invasions'),
    platform()
      .fetch(INCURSIONS, { headers: UA })
      .then((r) => (r.ok ? r.text() : ''))
  ])
  if (bounty.status === 'fulfilled' && bounty.value?.expiry) {
    const b = bounty.value
    const expiry = new Date(b.expiry < 1e11 ? b.expiry * 1000 : b.expiry).toISOString()
    if (b.zarimanFaction)
      data.zariman = { state: b.zarimanFaction === 'FC_GRINEER' ? 'grineer' : 'corpus', expiry }
    data.bounties = Object.entries<any[]>(b.bounties ?? {}).map(([tag, list]) => ({
      syndicate: SYNDICATES[tag] ?? prettyPath(tag.replace(/Syndicate$/, '')),
      expiry,
      list: (list ?? []).map((x) => ({
        node: nodeName(String(x.node ?? '')),
        challenge: challengeText[x.challenge] ?? challengeName(String(x.challenge ?? ''))
      }))
    }))
  } else
    throw new Error(
      `browse.wf oracle bounties: ${bounty.status === 'rejected' ? bounty.reason : 'no expiry'}`
    )
  if (invasions.status === 'rejected')
    throw new Error(`browse.wf oracle invasions: ${invasions.reason}`)
  for (const inv of invasions.value?.invasions ?? [])
    if (inv.id && Array.isArray(inv.missions)) data.invasionTypes[String(inv.id)] = inv.missions
  if (incursions.status === 'fulfilled' && incursions.value) {
    const today = parseIncursions(incursions.value)
    if (today)
      data.incursions = {
        nodes: today.nodes.map(nodeName),
        types: today.nodes.map(nodeType),
        expiry: today.expiry
      }
  }
  return data
}

const oracleCache = cachedLoad<Oracle | null>({
  download: downloadOracle,
  readSaved: async () => {
    const s = await readJson<{ at: number; v?: number; data: Oracle }>(
      platform().dataPath(ORACLE_FILE)
    ).catch(() => null)
    return s?.data ? { at: s.at, v: s.v, data: s.data } : null
  },
  save: (s) => writeJsonAtomic(platform().dataPath(ORACLE_FILE), s),
  empty: null,
  maxAge: ORACLE_MAX_AGE,
  retryAfter: ORACLE_MAX_AGE // bounties turn over every 2.5 h: an hour's wait is too long here
})

// Reward names and pictures come from the item data; the host plugs it in at startup.
// both builds call setWorldItemLookup at startup with gameData's lookups (index.ts, backend.ts)
interface ItemLookup {
  name: (path: string) => string | undefined
  image: (name: string, uniqueName?: string) => string | undefined
}
let items: ItemLookup = { name: () => undefined, image: () => undefined }
export function setWorldItemLookup(l: ItemLookup): void {
  items = l
}

export const getWorldState = shared(loadWorldState)
async function loadWorldState(): Promise<WorldState | null> {
  if (cache && Date.now() - cache.at < MAX_AGE_MS) {
    // the cycles must roll over on time, not wait for the cached minute to end
    return rollCycles(cache.data)
  }
  try {
    // names are a nice-to-have: without browse.wf the screens show raw node ids instead of nothing
    const [res, n] = await Promise.all([platform().fetch(FEED, { headers: UA }), loadNames()])
    if (!res.ok) throw new Error(`DE world state returned ${res.status}`)
    const ws: any = await res.json()
    void noteBuildLabel(ws.BuildLabel)
    // nothing downloaded and nothing saved: bounties and invasion types are left out
    const oracle = (await oracleCache.load()) ?? { invasionTypes: {}, at: Date.now() }
    const data = buildWorldState(ws, n, {
      itemName: (path) => items.name(path) ?? prettyPath(path),
      itemImage: (name, uniqueName) => items.image(name, uniqueName),
      zariman: oracle.zariman
    })
    data.bounties = oracle.bounties
    data.incursions = oracle.incursions
    data.oracleStale = Date.now() - oracle.at >= 2 * ORACLE_MAX_AGE
    // invasion titles get their mission types, e.g. "Kiliken (Venus) · Exterminate / Sabotage"
    for (const e of data.rewardEntries) {
      const types = e.kind === 'invasion' && oracle.invasionTypes[e.id.replace(/^invasion-/, '')]
      if (types) e.title += ` · ${[...new Set(types)].join(' / ')}`
    }
    cache = { at: Date.now(), data }
    return data
  } catch (e) {
    console.error('Could not load world state:', e)
    return cache?.data ?? null
  }
}
