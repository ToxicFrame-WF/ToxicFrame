import { STATS } from '../../backend/rivenStats.ts'
import { rivenType, SPLICED, type Riven, type VeiledRiven } from '../../backend/rivenGrade.ts'

export {
  abbr,
  abbrName,
  gradeRiven,
  rivenStats,
  rivenType,
  rollGrade
} from '../../backend/rivenGrade.ts'
export type { Grade, Riven, VeiledRiven } from '../../backend/rivenGrade.ts'
export { STATS }

// Rivens from the raw inventory. Unveiled rivens are Upgrades entries whose UpgradeFingerprint
// holds the weapon (compat), rank, MR (lvlReq), rerolls, polarity and the buff/curse tags.
// Veiled rivens are RawUpgrades stacks ("Raw…RandomMod").

/** A rolled (unveiled) riven entry; veiled ones are Raw...RandomMod stacks. */
export const isRolledRiven = (t: string): boolean => /Randomized\/.*RandomModRare$/.test(t)

const factionOf = (tag: string): string | undefined => /FactionDamage(\w+)/.exec(tag)?.[1]

// readable name; fire rate reads "Attack speed" on melee
export function statName(tag: string, melee = false): string {
  const faction = factionOf(tag)
  if (faction) return `Damage to ${faction === 'Corrupted' ? 'Orokin' : faction}`
  if (melee && tag === 'WeaponFireRateMod') return 'Attack speed'
  const known = STATS[tag]?.[1]
  if (known) return known
  const words = tag
    .replace(/^Weapon/, '')
    .replace(/Mod$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

interface Raw {
  ItemType?: string
  ItemCount?: number
  ItemId?: { $oid?: string }
  UpgradeFingerprint?: string
}

export function parseRivens(raw: Record<string, unknown>): {
  unveiled: Riven[]
  veiled: VeiledRiven[]
} {
  const arr = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]) : [])
  const unveiled: Riven[] = []
  for (const u of arr(raw.Upgrades)) {
    if (!u.ItemType || !isRolledRiven(u.ItemType)) continue
    let fp: {
      compat?: string
      lvl?: number
      lvlReq?: number
      rerolls?: number
      pol?: string
      buffs?: { Tag?: string; Value?: number }[]
      curses?: { Tag?: string; Value?: number }[]
    } = {}
    try {
      fp = JSON.parse(u.UpgradeFingerprint ?? '{}')
    } catch {
      // unreadable fingerprint: still list the riven with what we know
    }
    unveiled.push({
      id: u.ItemId?.$oid ?? `${u.ItemType}#${unveiled.length}`,
      type: rivenType(u.ItemType),
      weapon: fp.compat ?? '',
      rank: fp.lvl ?? 0,
      mr: fp.lvlReq ?? 0,
      rerolls: fp.rerolls ?? 0,
      polarity: fp.pol?.replace(/^AP_/, '').toLowerCase(),
      buffs: (fp.buffs ?? []).map((b) => statName(b.Tag ?? '', /Melee/.test(u.ItemType!))),
      curses: (fp.curses ?? []).map((c) => statName(c.Tag ?? '', /Melee/.test(u.ItemType!))),
      buffTags: (fp.buffs ?? []).map((b) => b.Tag ?? ''),
      curseTags: (fp.curses ?? []).map((c) => c.Tag ?? ''),
      buffRolls: (fp.buffs ?? []).map((b) => b.Value ?? 0),
      curseRolls: (fp.curses ?? []).map((c) => c.Value ?? 0),
      itemType: u.ItemType
    })
  }
  const veiled = arr(raw.RawUpgrades)
    .filter((u) => u.ItemType && /Randomized\/Raw\w+RandomMod$/.test(u.ItemType))
    .map((u) => ({ type: rivenType(u.ItemType!), count: u.ItemCount ?? 1 }))
  return { unveiled, veiled }
}

// How the game shows each stat: % for most, x1.15 for faction damage, flat for punch through,
// seconds for combo duration, a plain number for initial combo.
export function formatStat(tag: string, v: number): string {
  const sign = v < 0 ? '-' : '+'
  const a = Math.abs(v)
  if (/FactionDamage/.test(tag)) return `x${(1 + v).toFixed(2)}`
  if (tag === 'WeaponPunctureDepthMod' || tag === 'WeaponMeleeRangeIncMod')
    return `${sign}${a.toFixed(1)}`
  if (tag === 'ComboDurationMod') return `${sign}${a.toFixed(1)}s`
  if (tag === 'WeaponMeleeComboInitialBonusMod') return `${sign}${Math.round(a)}`
  return `${sign}${(a * 100).toFixed(1)}%`
}

// Riven name from its positive stats, checked against 15 live rivens: sort the positives by their
// roll (highest first); 2 stats -> prefix(1st) + suffix(2nd), 3 stats -> prefix(1st) "-"
// prefix(2nd) + suffix(3rd). Undefined when a part is unknown (stats that no longer roll).
export function rivenName(
  r: Pick<Riven, 'buffTags' | 'buffRolls'>,
  affix: Record<string, [string, string]>
): string | undefined {
  const order = r.buffTags
    .map((t, i) => ({ t, v: r.buffRolls[i] ?? 0 }))
    .sort((a, b) => b.v - a.v)
    .map((x) => affix[x.t] ?? SPLICED[x.t]?.affix)
  if (order.length < 2 || order.some((a) => !a)) return undefined
  const [a, b, c] = order as [string, string][]
  // a stat that no longer rolls may have only a prefix; the name is unknown if a needed part is
  if (c ? !a[0] || !b[0] || !c[1] : !a[0] || !b[1]) return undefined
  const name = c ? `${a[0]}-${b[0]}${c[1]}` : `${a[0]}${b[1]}`
  return name.charAt(0).toUpperCase() + name.slice(1)
}

// What the riven overlay shows for one card: each stat graded, the cheapest similar listings,
// the sheet's wanted stats and an overall verdict.
export interface RivenCard {
  name: string
  weapon: string
  verdict?: 'Bad' | 'OK' | 'Good' | 'Great'
  stats: { text: string; grade?: string; q?: number; curse: boolean; tag?: string }[]
  // the weapon's rolling plan, when there is one (tags, not names, so it lines up with `stats`)
  plan?: {
    pos: { tag: string; name: string; required: boolean }[]
    negs: { tag: string; name: string }[]
    minRoll?: number
    odds?: { cycles: number; kuva: number }
  }
  // locking one stat vs not: expected cycles and kuva to reach the plan / key stats
  lock?: {
    name: string
    free: { cycles: number; kuva: number }
    locked: { cycles: number; kuva: number }
    already: boolean // the cycle price is already doubled
  }
  similar: { price: number; attrs: { text: string; matched: boolean; positive: boolean }[] }[]
  wanted: { name: string; core: boolean }[] // sheet: wanted stats
  negatives: string[] // sheet: acceptable negatives
  find?: { slug: string; pos: string[]; neg?: string } // warframe.market slugs, for Find similar
}

// Average roll position of all stats in their ±10% range, 0–100. The negative stat counts
// inverted (smallest penalty = 100). Undefined without roll data.
export function perfectness(r: Pick<Riven, 'buffRolls' | 'curseRolls'>): number | undefined {
  const max = 2 ** 30
  const q = [...r.buffRolls.map((v) => v / max), ...r.curseRolls.map((v) => 1 - v / max)]
  if (!q.length) return undefined
  return (q.reduce((s, v) => s + v, 0) / q.length) * 100
}
