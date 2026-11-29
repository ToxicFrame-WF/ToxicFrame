// One lookup between the game's unique name (gameRef), the warframe.market slug and display
// names. Electron-free, shared by the main process and the renderer.
// Sources word things differently (@wfcd "Ash Prime Chassis" vs market "Ash Prime Chassis
// Blueprint"; market "War Blade" vs @wfcd "Broken War Blade"), so a name goes through, in order:
// exact market name, "... Blueprint", known set-part wording, then a normalized match.
type Entry = { name: string; gameRef?: string }

export interface ItemLookup {
  refToSlug: Record<string, string>
  slugToRef: Record<string, string>
  exact: Record<string, string> // lower-case market name
  setPart: Record<string, string> // lower-case "<set> <part without the set's tail words>"
  loose: Record<string, string> // normalized (letters/digits only)
}

export const normName = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '')
const clean = (name: string): string => name.toLowerCase().replace(/\s+/g, ' ').trim()

export function buildLookup(
  meta: Record<string, Entry>,
  sets: Record<string, { slug: string }[]> = {}
): ItemLookup {
  const l: ItemLookup = { refToSlug: {}, slugToRef: {}, exact: {}, setPart: {}, loose: {} }
  for (const [slug, e] of Object.entries(meta)) {
    if (e.gameRef) {
      l.refToSlug[e.gameRef] = slug
      l.slugToRef[slug] = e.gameRef
    }
    l.exact[clean(e.name)] ??= slug
    l.loose[normName(e.name)] ??= slug
  }
  // market parts without the set's name: "Broken War" + "War Blade" is @wfcd's "Broken War Blade"
  for (const [setSlug, parts] of Object.entries(sets)) {
    const base = meta[setSlug]?.name.replace(/ set$/i, '')
    if (!base) continue
    const bw = clean(base).split(' ')
    for (const p of parts) {
      const pn = meta[p.slug]?.name
      if (!pn || clean(pn).startsWith(clean(base) + ' ')) continue
      const w = clean(pn).split(' ')
      let k = Math.min(bw.length, w.length - 1) // longest tail of the set name the part starts with
      while (k > 0 && bw.slice(-k).join(' ') !== w.slice(0, k).join(' ')) k--
      l.setPart[`${clean(base)} ${w.slice(k).join(' ')}`] ??= p.slug
    }
  }
  return l
}

export function slugForName(l: ItemLookup, name: string): string | undefined {
  const n = clean(name).replace(/ \+\d+$/, '') // trade logs write a mod's rank as "+2"
  return (
    l.exact[n] ??
    l.exact[n + ' blueprint'] ?? // Warframe / archwing / necramech parts are traded as blueprints
    l.setPart[n] ??
    partAfterRepeat(l, n) ??
    l.loose[normName(n)] ??
    l.loose[normName(n) + 'blueprint']
  )
}

// "<item> <part>" where @wfcd's part name already starts with words of the item: "Broken War War
// Blade" is the market's "War Blade", "Bonewidow Bonewidow Capsule" its "Bonewidow Capsule"
function partAfterRepeat(l: ItemLookup, n: string): string | undefined {
  const w = n.split(' ')
  for (let k = 1; k < w.length; k++)
    if (w.slice(0, k).includes(w[k])) {
      const tail = w.slice(k).join(' ')
      const hit = l.exact[tail] ?? l.exact[tail + ' blueprint']
      if (hit) return hit
    }
  return undefined
}

/** The slug of a game item: its unique name when known, else its display name. */
export const slugFor = (l: ItemLookup, uniqueName?: string, name?: string): string | undefined =>
  (uniqueName && l.refToSlug[uniqueName]) || (name ? slugForName(l, name) : undefined)
