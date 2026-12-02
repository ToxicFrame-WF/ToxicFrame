// Parses DE's official drop tables page (warframe.com/droptables) into one index. Locations and
// chances follow what @wfcd/items produced from the same page, so consumers switch with few changes:
// chance is a percent (11 = 11%); enemy/container sources carry source-drop-chance x item chance;
// bounty/mission locations read "Header, Rotation A"; relic locations are "Axi A1 Relic" (Intact)
// or "Axi A1 Relic (Radiant)".
export interface Drop {
  location: string
  chance: number
  rarity?: string
  amount?: number
}
export interface RelicReward {
  name: string
  chance: number
  rarity?: string
}
export interface DropTables {
  items: Record<string, Drop[]> // lower-cased item name -> drops (also the name without "50X ")
  relics: Record<string, Record<string, RelicReward[]>> // 'axi a1 relic' -> 'Intact' -> rewards
}

// Sections listing "location -> items"; the value prefixes bounty headers with their hub.
// The ...ByDrop sections repeat the ...ByAvatar ones inverted, so they are skipped.
const MISSION_LIKE: Record<string, string> = {
  missionRewards: '',
  keyRewards: '',
  transientRewards: '',
  sortieRewards: '',
  cetusRewards: 'Earth/Cetus',
  solarisRewards: 'Venus/Orb Vallis',
  deimosRewards: 'Deimos/Cambion Drift',
  zarimanRewards: 'Zariman Ten Zero',
  entratiLabRewards: "Deimos/Albrecht's Laboratories",
  hexRewards: 'Höllvania'
}
const BY_SOURCE = [
  'modByAvatar',
  'blueprintByAvatar',
  'resourceByAvatar',
  'sigilByAvatar',
  'additionalItemByAvatar',
  'relicByAvatar'
]

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
}
const text = (s: string): string =>
  s
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (m, d, x, n) =>
      d ? String.fromCodePoint(+d) : x ? String.fromCodePoint(parseInt(x, 16)) : (ENTITIES[n] ?? m)
    )
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {2,}\(/g, ' (') // "Tier 1  (Normal)": @wfcd collapses this but keeps "Level  55 - 60"
    .trim()

const round2 = (n: number): number => Math.round(n * 100) / 100
const CHANCE = /^(.*?)\s*\(([\d.]+)%\)$/
const RELIC_HEAD = /^(.+ Relic) \((\w+)\)$/

function addDrop(items: DropTables['items'], rawName: string, drop: Drop): void {
  const m = /^([\d,]+)X (.+)$/.exec(rawName)
  const keys = [rawName.toLowerCase()]
  if (m) {
    drop.amount = Number(m[1].replace(/,/g, ''))
    keys.push(m[2].toLowerCase())
  }
  for (const k of keys) (Object.hasOwn(items, k) ? items[k] : (items[k] = [])).push(drop)
}

interface Row {
  th: string[]
  td: string[]
}
function* rows(section: string): Generator<Row> {
  for (const r of section.matchAll(/<tr[^>]*>(.*?)<\/tr>/gis)) {
    const row: Row = { th: [], td: [] }
    for (const c of r[1].matchAll(/<(th|td)[^>]*>(.*?)<\/\1>/gis))
      row[c[1].toLowerCase() as 'th' | 'td'].push(text(c[2]))
    yield row
  }
}

export function parseDropTables(html: string): DropTables {
  const out: DropTables = { items: {}, relics: {} }
  for (const part of html.split('<h3 id="').slice(1)) {
    const id = part.slice(0, part.indexOf('"'))
    const end = part.indexOf('</table>')
    const body = end < 0 ? part : part.slice(0, end)
    if (id === 'relicRewards') parseRelics(body, out)
    else if (Object.hasOwn(MISSION_LIKE, id))
      parseMissions(body, MISSION_LIKE[id], id === 'sortieRewards', out)
    else if (BY_SOURCE.includes(id)) parseBySource(body, out)
  }
  return out
}

function parseMissions(body: string, prefix: string, sortie: boolean, out: DropTables): void {
  let header = ''
  let rotation = ''
  for (const { th, td } of rows(body)) {
    if (th.length && !td.some(Boolean)) {
      const t = th[th.length - 1]
      if (/^rotation /i.test(t)) rotation = t
      else if (/^(final )?stage/i.test(t))
        continue // stages are not told apart (as in @wfcd)
      else if (t) {
        header = sortie
          ? 'Sorties'
          : prefix
            ? `${prefix} (${t})`
            : t.replace(/^(Event: |Sanctuary\/)/, '')
        rotation = ''
      }
      continue
    }
    if (th.length) continue
    const m = CHANCE.exec(td[td.length - 1] ?? '')
    const name = td[td.length - 2]
    if (!m || !name || !header) continue
    addDrop(out.items, name, {
      location: rotation ? `${header}, ${rotation}` : header,
      chance: Number(m[2]),
      rarity: m[1] || undefined
    })
  }
}

function parseBySource(body: string, out: DropTables): void {
  let source = ''
  let sourceChance = 100
  for (const { th, td } of rows(body)) {
    if (th.length) {
      source = th[0]
      sourceChance = Number(/([\d.]+)%/.exec(th[1] ?? '')?.[1] ?? 100)
      continue
    }
    const m = CHANCE.exec(td[td.length - 1] ?? '')
    const name = td[td.length - 2]
    if (!m || !name || !source) continue
    addDrop(out.items, name, {
      location: source,
      chance: round2((sourceChance * Number(m[2])) / 100),
      rarity: m[1] || undefined
    })
  }
}

function parseRelics(body: string, out: DropTables): void {
  let relic = ''
  let refinement = ''
  for (const { th, td } of rows(body)) {
    if (th.length) {
      const m = RELIC_HEAD.exec(th[0])
      relic = m?.[1] ?? ''
      refinement = m?.[2] ?? ''
      if (m) (out.relics[relic.toLowerCase()] ??= {})[refinement] = []
      continue
    }
    const m = CHANCE.exec(td[1] ?? '')
    if (!m || !relic || !td[0]) continue
    const rarity = m[1] || undefined
    out.relics[relic.toLowerCase()][refinement].push({ name: td[0], chance: Number(m[2]), rarity })
    addDrop(out.items, td[0], {
      location: refinement === 'Intact' ? relic : `${relic} (${refinement})`,
      chance: Number(m[2]),
      rarity
    })
  }
}
