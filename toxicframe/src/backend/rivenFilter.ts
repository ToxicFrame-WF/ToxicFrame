// Riven Finder listing match, moved from the renderer so the backend does not import it.

export interface Want {
  slug: string // warframe.market attribute slug
  required: boolean // false = preferred: only raises the match %
}
export interface Filter {
  pos: Want[] // up to 3
  neg?: Want // up to 1
  priceMin?: number
  priceMax?: number
  rerollMin?: number
  rerollMax?: number
  minMatch: number // 0-100
  mustNeg: boolean
}

// Match % = wanted stats the listing has (a positive for pos, a negative for neg) / wanted stats.
// null = filtered out (a required stat is missing, or a range / min match / must-have-negative fails).
export function matchListing(
  l: { price: number; rerolls: number; attrs: { slug: string; positive: boolean }[] },
  f: Filter
): { pct: number; hit: Set<string> } | null {
  const inRange = (v: number, lo?: number, hi?: number): boolean =>
    (lo === undefined || v >= lo) && (hi === undefined || v <= hi)
  if (!inRange(l.price, f.priceMin, f.priceMax) || !inRange(l.rerolls, f.rerollMin, f.rerollMax))
    return null
  if (f.mustNeg && !l.attrs.some((a) => !a.positive)) return null
  const has = (w: Want, positive: boolean): boolean =>
    l.attrs.some((a) => a.slug === w.slug && a.positive === positive)
  const wants: [Want, boolean][] = [...f.pos.map((w): [Want, boolean] => [w, true])]
  if (f.neg) wants.push([f.neg, false])
  const hit = new Set<string>()
  for (const [w, positive] of wants) {
    if (has(w, positive)) hit.add(w.slug)
    else if (w.required) return null
  }
  const pct = wants.length ? Math.round((hit.size / wants.length) * 100) : 100
  return pct >= f.minMatch ? { pct, hit } : null
}
