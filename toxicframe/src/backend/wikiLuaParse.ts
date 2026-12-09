// Parser for the Lua table literals in the wiki's data modules, and the extraction of the few
// wiki-only fields the app needs. Pure (no Electron) so tests can import it.
import { plainLotusPath } from './lotusPath.ts'
import type { AttackMode } from './weaponStats'

export type LuaValue = string | number | boolean | null | LuaValue[] | { [k: string]: LuaValue }

export interface WikiData {
  mods: Record<
    string,
    {
      image?: string
      link?: string
      name?: string
      tradable?: boolean
      rarity?: string
      polarity?: string
      baseDrain?: number
      maxRank?: number
      description?: string
      type?: string
      augment?: boolean
    }
  >
  frames: Record<
    string,
    { polarities?: string[]; aura?: string; exilus?: string; link?: string; image?: string }
  >
  weapons: Record<
    string,
    {
      polarities?: string[]
      exilus?: string
      link?: string
      image?: string
      kind?: string // wiki Class: Rifle, Pistol, Bow ...
      attacks?: AttackMode[]
    }
  >
}

const ESC: Record<string, string> = { n: '\n', t: '\t', r: '\r' }
const SKIP = Symbol('skip')
const LITERAL =
  /^(?:-?(?:0[xX][0-9a-fA-F]+|\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|true|false|nil)\s*(?=[,;}])/

class Reader {
  i = 0
  readonly s: string
  constructor(s: string) {
    this.s = s
  }

  ws(): void {
    const s = this.s
    for (;;) {
      while (this.i < s.length && /\s/.test(s[this.i])) this.i++
      if (!s.startsWith('--', this.i)) return
      const m = /^--\[(=*)\[/.exec(s.slice(this.i, this.i + 40))
      if (m) {
        const end = s.indexOf(`]${m[1]}]`, this.i)
        this.i = end < 0 ? s.length : end + m[1].length + 2
      } else {
        while (this.i < s.length && s[this.i] !== '\n') this.i++
      }
    }
  }

  string(): string {
    const s = this.s
    const q = s[this.i++]
    let out = ''
    while (this.i < s.length && s[this.i] !== q) {
      if (s[this.i] === '\\') {
        const c = s[++this.i]
        out += ESC[c] ?? c
      } else out += s[this.i]
      this.i++
    }
    this.i++
    return out
  }

  // Anything we cannot read (function calls, expressions): skip to the next top-level , ; or }
  skipExpr(): typeof SKIP {
    let depth = 0
    while (this.i < this.s.length) {
      const c = this.s[this.i]
      if (c === '"' || c === "'") {
        this.string()
        continue
      }
      if (c === '{' || c === '(' || c === '[') depth++
      else if (c === '}' || c === ')' || c === ']') {
        if (depth === 0) break
        depth--
      } else if ((c === ',' || c === ';') && depth === 0) break
      this.i++
    }
    return SKIP
  }

  value(): LuaValue | typeof SKIP {
    this.ws()
    const s = this.s
    const c = s[this.i]
    if (c === '{') return this.table()
    if (c === '"' || c === "'") {
      const v = this.string()
      this.ws()
      return /[,;}]/.test(s[this.i] ?? '}') ? v : this.skipExpr() // `"a" .. x` is not a literal
    }
    const long = /^\[(=*)\[/.exec(s.slice(this.i, this.i + 40))
    if (long) {
      const close = `]${long[1]}]`
      const end = s.indexOf(close, this.i)
      if (end < 0) return SKIP
      const v = s.slice(this.i + long[0].length, end)
      this.i = end + close.length
      return v
    }
    const m = LITERAL.exec(s.slice(this.i, this.i + 60))
    if (!m) return this.skipExpr()
    this.i += m[0].length
    const t = m[0].trim()
    if (t === 'true') return true
    if (t === 'false') return false
    if (t === 'nil') return null
    return Number(t)
  }

  table(): LuaValue {
    const s = this.s
    this.i++ // {
    const arr: LuaValue[] = []
    const obj: { [k: string]: LuaValue } = {}
    let named = false
    for (;;) {
      this.ws()
      if (this.i >= s.length) break
      if (s[this.i] === '}') {
        this.i++
        break
      }
      if (s[this.i] === ',' || s[this.i] === ';') {
        this.i++
        continue
      }
      let key: string | null = null
      const rest = s.slice(this.i, this.i + 300)
      const km = /^\[\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|(-?\d+))\s*\]\s*=(?!=)/.exec(
        rest
      )
      const nm = /^([A-Za-z_]\w*)\s*=(?!=)/.exec(rest)
      if (km) {
        key = km[1] ?? km[2] ?? km[3]
        this.i += km[0].length
      } else if (nm) {
        key = nm[1]
        this.i += nm[0].length
      }
      const v = this.value()
      if (v === SKIP) continue
      if (key !== null) {
        named = true
        obj[key] = v
      } else arr.push(v)
    }
    return named ? obj : arr
  }
}

// The first table after `return` or `local name =`. Null when the file has none.
export function parseLuaTable(src: string): LuaValue | null {
  const m = /(?:^|\n)\s*(?:return|local\s+\w+\s*=)\s*\{/.exec(src)
  if (!m) return null
  const r = new Reader(src)
  r.i = m.index + m[0].length - 1
  try {
    return r.table()
  } catch {
    return null
  }
}

// Every table in the tree that has an InternalName string, whatever the nesting around it.
function* entries(v: LuaValue): Generator<{ [k: string]: LuaValue }> {
  if (!v || typeof v !== 'object') return
  if (!Array.isArray(v) && typeof v.InternalName === 'string') yield v
  for (const x of Array.isArray(v) ? v : Object.values(v)) yield* entries(x)
}

const norm = (n: string): string => plainLotusPath(n.trim())
const str = (v: LuaValue | undefined): string | undefined =>
  typeof v === 'string' && v ? v : undefined
// Same spelling as @wfcd/items ('madurai'); the renderer maps these names to symbols
const pol = (v: LuaValue | undefined): string | undefined => {
  const p = str(v)?.toLowerCase()
  return p === 'none' ? undefined : p
}
const pols = (v: LuaValue | undefined): string[] | undefined =>
  Array.isArray(v) ? v.map(pol).filter((x): x is string => !!x) : undefined
const url = (link: string | undefined): string | undefined =>
  link && `https://wiki.warframe.com/w/${link.replace(/ /g, '_')}`
const img = (file: string | undefined): string | undefined =>
  file && `https://wiki.warframe.com/images/${encodeURIComponent(file)}`

const num = (v: LuaValue | undefined): number | undefined => (typeof v === 'number' ? v : undefined)
const pct = (v: LuaValue | undefined): number | undefined =>
  typeof v === 'number' ? Math.round(v * 10000) / 100 : undefined // wiki fractions -> percent

// Wiki Attacks list -> small per-mode stats; attacks without damage are dropped.
function attacksOf(v: LuaValue | undefined): AttackMode[] {
  if (!Array.isArray(v)) return []
  const out: AttackMode[] = []
  for (const a of v) {
    if (!a || typeof a !== 'object' || Array.isArray(a)) continue
    const damage: Record<string, number> = {}
    const d = a.Damage
    if (d && typeof d === 'object' && !Array.isArray(d))
      for (const [k, x] of Object.entries(d)) if (typeof x === 'number') damage[k.toLowerCase()] = x
    if (!Object.keys(damage).length) continue
    out.push({
      name: str(a.AttackName) ?? 'Attack',
      crit: pct(a.CritChance),
      critMult: num(a.CritMultiplier),
      status: pct(a.StatusChance),
      fireRate: num(a.FireRate),
      damage
    })
  }
  return out
}

// Which module fills which part of WikiData. Weapon modules are the per-slot subpages
// (Weapons/data/primary …) since Module:Weapons/data itself is only code.
export const MODS_MODULES = ['Mods', 'Arcane']
export const FRAME_MODULES = ['Warframes']
export const WEAPON_MODULES = [
  'Weapons/primary',
  'Weapons/secondary',
  'Weapons/melee',
  'Weapons/archwing',
  'Weapons/companion',
  'Weapons/railjack',
  'Weapons/modular',
  'Weapons/misc',
  'Companions'
]

export function buildWikiData(modules: Record<string, string>): WikiData {
  const out: WikiData = { mods: {}, frames: {}, weapons: {} }
  const each = (names: string[], fn: (e: { [k: string]: LuaValue }, id: string) => void): void => {
    for (const n of names) {
      const t = modules[n] === undefined ? null : parseLuaTable(modules[n])
      if (t) for (const e of entries(t)) fn(e, norm(e.InternalName as string))
    }
  }
  each(MODS_MODULES, (e, id) => {
    const image = img(str(e.Image))
    const link = url(str(e.Link))
    const rarity = str(e.Rarity)?.split(/\s+/)[0] // a few entries list several
    const m = {
      ...(image && { image }),
      ...(link && { link }),
      ...(str(e.Name) && { name: str(e.Name) }),
      ...(typeof e.Tradable === 'boolean' && { tradable: e.Tradable }),
      ...(rarity && { rarity }),
      ...(pol(e.Polarity) && { polarity: pol(e.Polarity) }),
      ...(num(e.BaseDrain) !== undefined && { baseDrain: num(e.BaseDrain) }),
      ...(num(e.MaxRank) !== undefined && { maxRank: num(e.MaxRank) }),
      ...(str(e.Description) && { description: str(e.Description) }),
      ...(str(e.Type) && { type: str(e.Type) }),
      ...(e.IsAbilityAugment === true && { augment: true })
    }
    if (Object.keys(m).length) out.mods[id] = m
  })
  each(FRAME_MODULES, (e, id) => {
    const link = url(str(e.Link))
    out.frames[id] = {
      ...(pols(e.Polarities) && { polarities: pols(e.Polarities) }),
      ...(pol(e.AuraPolarity) && { aura: pol(e.AuraPolarity) }),
      ...(pol(e.ExilusPolarity) && { exilus: pol(e.ExilusPolarity) }),
      ...(link && { link }),
      ...(img(str(e.Image)) && { image: img(str(e.Image)) })
    }
  })
  each(WEAPON_MODULES, (e, id) => {
    const link = url(str(e.Link))
    const attacks = attacksOf(e.Attacks)
    out.weapons[id] = {
      ...(str(e.Class) && { kind: str(e.Class) }),
      ...(attacks.length && { attacks }),
      ...(pols(e.Polarities) && { polarities: pols(e.Polarities) }),
      ...(pol(e.ExilusPolarity) && { exilus: pol(e.ExilusPolarity) }),
      ...(link && { link }),
      ...(img(str(e.Image)) && { image: img(str(e.Image)) })
    }
  })
  return out
}
