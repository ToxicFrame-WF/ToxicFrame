// Backend copy of the riven stat helpers (ADR 0003): the authority. The renderer keeps its own
// copy in rivens.ts / rivenFilter.ts; tests/fixtures/helpers.json keeps both in step.
import statsJson from './rivenStats.json' with { type: 'json' }

// Game stat tag -> [abbreviation used by the grade sheet, readable name]
export const STATS: Record<string, [string, string]> = statsJson as unknown as Record<
  string,
  [string, string]
>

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

const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/\bvs\.?\b/g, 'to')
    .replace(/[^a-z]/g, '')
const TAG_BY_NAME = new Map(Object.entries(STATS).map(([tag, [, name]]) => [norm(name), tag]))
TAG_BY_NAME.set('fireratesattackspeed', 'WeaponFireRateMod')
TAG_BY_NAME.set('firerateattackspeed', 'WeaponFireRateMod') // wfm: "Fire Rate / Attack Speed"
TAG_BY_NAME.set('criticalchanceforslideattack', 'SlideAttackCritChanceMod')
// wfm calls both weapon kinds' damage stat just "Damage"
export const tagOf = (name: string, melee = false): string | undefined => {
  const f = /^Damage (?:to|vs\.?) (\w+)/i.exec(name)?.[1]
  if (f) return `WeaponFactionDamage${f === 'Orokin' ? 'Corrupted' : f}`
  return norm(name) === 'damage' || norm(name) === 'basedamagemeleedamage'
    ? melee
      ? 'WeaponMeleeDamageMod'
      : 'WeaponDamageAmountMod'
    : TAG_BY_NAME.get(norm(name))
}
