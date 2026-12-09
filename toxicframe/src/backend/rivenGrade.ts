import { STATS } from './rivenStats.ts'

// Riven grading rules, moved from the renderer so the backend does not import it.

export interface Riven {
  id: string
  type: string // Rifle, Shotgun, Pistol, Melee, …
  weapon: string // compat unique name
  rank: number
  mr: number
  rerolls: number
  polarity?: string
  buffs: string[]
  curses: string[]
  buffTags: string[] // raw game tags, for grading
  curseTags: string[]
  buffRolls: number[] // raw roll per stat (0 … 2^30), for the percentages
  curseRolls: number[]
  itemType: string // riven unique name (its type decides the base values)
}
export interface VeiledRiven {
  type: string
  count: number
}

const TYPE = /Randomized\/(?:Lotus|Player|Raw)(\w+?)(?:Weapon)?RandomMod/

const FACTION: Record<string, string> = {
  Grineer: 'DTG',
  Corpus: 'DTC',
  Infested: 'DTI',
  Corrupted: 'DTO'
}
const factionOf = (tag: string): string | undefined => /FactionDamage(\w+)/.exec(tag)?.[1]

// abbreviation used by the grade sheet; fire rate is "AS" on melee
export const abbr = (tag: string, melee: boolean): string => {
  const faction = factionOf(tag)
  const a = faction ? (FACTION[faction] ?? tag) : (STATS[tag]?.[0] ?? tag)
  return melee && a === 'FR' ? 'AS' : a
}

export function rivenType(itemType: string): string {
  const m = TYPE.exec(itemType)
  return m ? m[1].replace(/^Modular/, 'Modular ').replace('Archgun', 'Arch-gun') : 'Riven'
}

export type Grade = 'Perfect' | 'Good' | 'OK' | 'Bad'
// Our reading of the sheet (it has no exact formula):
// every required stat present, every positive wanted and the negative (if any) acceptable ->
// Perfect; at least 2 wanted positives (any negative) -> Good; at least 1 wanted
// positive -> OK; else Bad.
export function gradeRiven(
  r: Pick<Riven, 'buffTags' | 'curseTags' | 'type'>,
  rule: { core?: string[]; good: string[]; neg: string[] } | undefined
): Grade | undefined {
  if (!rule) return undefined
  const melee = /Melee/.test(r.type)
  const wanted = r.buffTags.filter((t) => rule.good.includes(abbr(t, melee))).length
  const negOk = r.curseTags.every((t) => rule.neg.includes(abbr(t, melee)))
  const tags = r.buffTags.map((t) => abbr(t, melee))
  const coreOk = (rule.core ?? []).every((c) => tags.includes(c))
  if (wanted === r.buffTags.length && wanted > 0 && negOk && coreOk) return 'Perfect'
  if (wanted >= 2) return 'Good' // a non-preferred negative only costs Perfect
  if (wanted >= 1) return 'OK'
  return 'Bad'
}

// Riven stat values, the formula the community calculators use (it matches in-game numbers):
// base value x 90 x 1.2 (dispositions were retired; every weapon is 1.2) x count multiplier x roll (0.9 … 1.1) x (rank + 1) / 9.
// Count multiplier: 2 positives 0.99 (1.2375 with a negative), 3 positives 0.75 (0.9375);
// the negative itself is x -0.495 with 2 positives, x -0.75 with 3.
export function rivenStats(
  r: Pick<Riven, 'buffTags' | 'curseTags' | 'buffRolls' | 'curseRolls' | 'rank' | 'itemType'>,
  data: { values: Record<string, Record<string, number>> }
): { buffs: (number | undefined)[]; curses: (number | undefined)[] } {
  const disp = 1.2
  const table = data.values[r.itemType] ?? {}
  // a stat no longer in the type's table (old rivens): borrow its base from any riven type
  const base = (tag: string): number | undefined =>
    table[tag] ?? Object.values(data.values).find((t) => tag in t)?.[tag] ?? SPLICED[tag]?.base
  const two = r.buffTags.length === 2
  const neg = r.curseTags.length > 0
  const buffMult = two ? (neg ? 1.2375 : 0.99) : neg ? 0.9375 : 0.75
  const curseMult = two ? -0.495 : -0.75
  const val = (tag: string, roll: number, mult: number): number | undefined => {
    const b = base(tag)
    if (b === undefined) return undefined
    return b * 90 * disp * mult * (0.9 + (0.2 * roll) / 2 ** 30) * ((r.rank + 1) / 9)
  }
  return {
    buffs: r.buffTags.map((t, i) => val(t, r.buffRolls[i] ?? 0, buffMult)),
    curses: r.curseTags.map((t, i) => val(t, r.curseRolls[i] ?? 0, curseMult))
  }
}

// Letter for how good one roll is (0 = worst possible, 1 = best). Negatives are better when
// smaller, so pass 1 - roll for them. Our own scale.
export function rollGrade(q: number): string {
  const steps: [number, string][] = [
    [0.95, 'S'], // a near-max roll
    [0.85, 'A+'],
    [0.75, 'A'],
    [0.7, 'A-'],
    [0.55, 'B+'],
    [0.45, 'B'],
    [0.35, 'B-'],
    [0.25, 'C+'],
    [0.15, 'C'],
    [0.05, 'C-']
  ]
  return steps.find(([min]) => q >= min)?.[1] ?? 'D'
}

// Readable name for a sheet abbreviation, for the recommended-stats lists.
const ABBR_NAME: Record<string, string> = {
  AS: 'Attack speed',
  CORRO: 'Corrosive',
  VIRAL: 'Viral',
  WEAKDMG: 'Weak point damage',
  SDMG: 'Status damage',
  DTG: 'Damage to Grineer',
  DTC: 'Damage to Corpus',
  DTI: 'Damage to Infested',
  DTO: 'Damage to Orokin',
  DTS: 'Damage to Scaldra',
  DTT: 'Damage to Techrot',
  WUP: 'Wind up speed',
  SLAMDAM: 'Slam damage'
}
export function abbrName(a: string): string {
  return ABBR_NAME[a] ?? Object.values(STATS).find(([ab]) => ab === a)?.[1] ?? a
}

// Spliced traits (Update 44.1 Riven Splicing) are missing from the game's normal riven stat
// tables. Values from wiki.warframe.com/w/Riven_Mods: base value at rank 8 / 90 (Gas and Corrosive
// 90%, Ammo Efficiency 45%) and the name parts.
// shortcut: only the spliced traits seen on a live account so far; add Viral, Radiation, Blast,
// Magnetic, Status Damage, Weakpoint and melee ones when their game tags show up in a riven.
export const SPLICED: Record<string, { base: number; affix: [string, string] }> = {
  WeaponGasDamageMod: { base: 0.01, affix: ['cali', 'fel'] },
  WeaponCorrosiveDamageMod: { base: 0.01, affix: ['cori', 'or'] },
  WeaponAmmoEfficiency: { base: 0.005, affix: ['parci', 'pia'] }
}
