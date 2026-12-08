// Reads the text of a riven card ("Bubonico Deci-toxifel", "+106% Status Duration",
// "x0.56 Damage to Grineer"; the MR line is ignored). No Electron here, so tests can load it.
import { matchPart } from './partMatch.ts'
import { STATS, formatStat, statName } from '../renderer/src/rivens.ts'

export interface ParsedStat {
  text: string // as the card shows it
  label: string
  tag?: string // game stat tag, when the label is a known stat
  value: number // fraction (+106% -> 1.06); a faction multiplier x0.56 -> -0.44
}
export interface ParsedRiven {
  name: string
  weapon?: string
  stats: ParsedStat[] // positives first, the negative (if any) last, as the card shows them
}

const STAT_TAGS: [string, string][] = [
  ...Object.keys(STATS).map((t): [string, string] => [statName(t), t]),
  ...['Grineer', 'Corpus', 'Infested', 'Corrupted'].map((f): [string, string] => [
    statName(`WeaponFactionDamage${f}`),
    `WeaponFactionDamage${f}`
  ]),
  ['Attack speed', 'WeaponFireRateMod']
]
export const tagFromLabel = (label: string): string | undefined => {
  const m = matchPart(
    label,
    STAT_TAGS.map((s) => s[0]),
    0.6
  )
  return m ? STAT_TAGS.find((s) => s[0] === m.name)?.[1] : undefined
}

// OCR splits "81 .1" and reads the % sign as "0/0" now and then; the label may be lost behind an icon
// ("+1 31 .70/0 z Toxin" = +131.7% Toxin: the element icon reads as a stray letter)
const STAT = /(?:^|[^a-z])([+\-�]|x)\s*(\d[\d ]*(?:\s?[.,]\s?\d+)?)\s*(%|s)?\s*(.*)$/i

export function parseRivenText(lines: string[], weapons: string[]): ParsedRiven {
  const stats: ParsedStat[] = []
  let name = ''
  let lastRaw = '' // the last stat's label as the card wrote it, for a wrapped second line
  let lastNum = ''
  // OCR can join the faction line onto the stat above: "+142.4% Finisher damage x0.62 Damage to …"
  const split = lines.flatMap((l) => l.split(/\s+(?=x\s*\d[\d.,]*\s+damage to )/i))
  for (const line of split.map((l) => l.trim()).filter(Boolean)) {
    // melee crit chance wraps "(x2 for Heavy Attacks)" onto its own line
    if (line.startsWith('(') && stats.length) {
      stats[stats.length - 1].text += ` ${line}`
      continue
    }
    // "+146.5% Critical Chance" / "for Slide Attack" is one stat: crit chance on slide
    if (/^for slide attack/i.test(line) && stats.length) {
      const last = stats[stats.length - 1]
      last.text += ' on slide'
      last.label = 'Critical chance on slide'
      last.tag = 'SlideAttackCritChanceMod'
      continue
    }
    // faction damage is always a multiplier, but the "x" at the card's edge can get lost
    const m = STAT.exec(
      line.replace(/0\s*\/\s*0/g, '%').replace(/^(?=\d[\d.,\s]*damage to )/i, 'x')
    )
    if (m) {
      const raw = m[4].replace(/^\S\s+/, '') // a lone icon letter before the label
      const tag = tagFromLabel(raw)
      // one tag can have two names (Fire rate / Attack speed): keep the one the card used
      const names = STAT_TAGS.filter((t) => t[1] === tag).map((t) => t[0])
      const label = tag ? (matchPart(raw, names, 0)?.name ?? names[0]) : raw
      let num = m[2].replace(/\s/g, '').replace(',', '.')
      let unit = m[3]
      const sign = m[1].toLowerCase()
      // a stat the game always shows in % lost its sign: OCR read "+91.4%" as "+91.496"
      // (the % became a digit; the card shows one decimal)
      if (!unit && sign !== 'x' && tag && formatStat(tag, 1).endsWith('%')) {
        num = num.replace(/(\.\d)\d+$/, '$1')
        unit = '%'
      }
      const n = Number(num)
      const value =
        sign === 'x' ? n - 1 : (sign === '+' ? 1 : -1) * (unit === 's' || !unit ? n : n / 100)
      lastRaw = raw
      lastNum = `${m[1]}${num}${unit ? (unit === 's' ? 's' : '%') : ''}`
      stats.push({
        text: `${lastNum} ${label}`.trim(),
        label,
        tag,
        value
      })
    } else if (!stats.length)
      name += name.endsWith('-') ? line : ` ${line}`.trimEnd() // wrapped name
    else if (/^damage to /i.test(line)) {
      // a faction stat whose "x0.57" was covered (the Confirm animation's shards): its own stat,
      // never the end of the line above; without a number it is left out (a later read has it)
    } else if (/^[a-z]/i.test(line) && !/^mr(?![a-z])/i.test(line)) {
      // a long label wraps: "-100.2% Chance to Gain" / "Combo Count"
      const last = stats[stats.length - 1]
      lastRaw = `${lastRaw} ${line}`
      const tag = tagFromLabel(lastRaw)
      last.text = `${last.text} ${line}`
      if (tag) {
        // keep the card's wording when the tag has two names (as for a one-line stat)
        const names = STAT_TAGS.filter((t) => t[1] === tag).map((t) => t[0])
        last.tag = tag
        last.label = matchPart(lastRaw, names, 0)?.name ?? names[0]
        last.text = `${lastNum} ${last.label}`
      }
    }
  }
  name = name.trim()
  // the weapon is the name's first words ("Dual Toxocyst Deci-toxifel")
  const words = name.split(/\s+/)
  let weapon: string | undefined
  let best = 0.8
  // the box may catch a stray line of card art above the name, so the weapon can start later
  let from = 0
  for (let i = 0; i < words.length - 1; i++)
    for (let k = 1; k <= Math.min(3, words.length - 1 - i); k++) {
      const w = matchPart(words.slice(i, i + k).join(' '), weapons)
      if (w && (w.score > best || (w.score === best && i === from))) {
        best = w.score
        weapon = w.name
        from = i
      }
    }
  return { name: words.slice(from).join(' '), weapon, stats }
}

// The label next to an element icon can get lost ("+126.1%" with "Slash" unread). The riven's
// name is built from its positives: 2 -> prefix + suffix, 3 -> prefix-prefix + suffix (order
// unknown here), so the one stat that rebuilds the name read from the card is the lost one.
export function fillLostLabel(
  p: ParsedRiven,
  affix: Record<string, [string, string]>
): ParsedRiven {
  const lost = p.stats.filter((s) => !s.tag && s.value > 0)
  const pos = p.stats.filter((s) => s.value > 0)
  if (lost.length !== 1 || pos.length < 2 || pos.length > 3) return p
  const target = (p.name.split(/\s+/).pop() ?? '').toLowerCase()
  const known = pos.flatMap((s) => (s.tag ? [s.tag] : []))
  const build = (o: string[]): string => {
    const [a, b, c] = o.map((t) => affix[t] ?? ['', ''])
    return c ? `${a[0]}-${b[0]}${c[1]}` : `${a[0]}${b[1]}`
  }
  const orders = (ts: string[]): string[][] =>
    ts.length < 2
      ? [ts]
      : ts.flatMap((t, i) => orders(ts.filter((_, j) => j !== i)).map((o) => [t, ...o]))
  const fits = Object.keys(affix).filter(
    (t) =>
      !known.includes(t) && orders([...known, t]).some((o) => build(o).toLowerCase() === target)
  )
  if (fits.length !== 1) return p
  const label = STAT_TAGS.find((s) => s[1] === fits[0])?.[0] ?? fits[0]
  return {
    ...p,
    stats: p.stats.map((s) =>
      s === lost[0] ? { ...s, tag: fits[0], label, text: `${s.text} ${label}`.trim() } : s
    )
  }
}
