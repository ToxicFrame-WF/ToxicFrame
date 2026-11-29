// One shared load of @wfcd/items: every `new Items()` re-reads/resolves/sorts all categories,
// so the app builds it once and hands out category slices. Electron-free.
import Items from '@wfcd/items'

type Raw = { category?: string; uniqueName?: string }

let all: Raw[] | null = null
const byCategory = new Map<string, Raw[]>()
let sentinelWeapons: Set<string> | null = null

// SentinelWeapons.json items carry category 'Primary', so the field alone cannot tell them apart.
function sentinelWeaponNames(): Set<string> {
  if (!sentinelWeapons) {
    sentinelWeapons = new Set()
    // no component resolving: only the names are needed
    for (const i of new Items({
      category: ['SentinelWeapons'] as never,
      resolveComponents: false
    }) as unknown as Raw[])
      if (i.uniqueName) sentinelWeapons.add(i.uniqueName)
  }
  return sentinelWeapons
}

/** Items of the given categories (all when omitted), name-sorted like `new Items({category})`. Do not mutate. */
export function wfcdItems(categories?: readonly string[]): Raw[] {
  all ??= new Items({}) as unknown as Raw[]
  if (!categories) return all
  const key = [...categories].sort().join('|')
  let out = byCategory.get(key)
  if (!out) {
    const want = new Set(categories)
    const sw = want.has('SentinelWeapons')
    const swNames = sw || want.has('Primary') ? sentinelWeaponNames() : null
    out = all.filter((i) => {
      const isSw = !!swNames && !!i.uniqueName && swNames.has(i.uniqueName)
      return isSw ? sw : want.has(i.category ?? '')
    })
    byCategory.set(key, out)
  }
  return out
}
