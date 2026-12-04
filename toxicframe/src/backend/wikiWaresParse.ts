// Syndicate vendor wares from the wiki's {{SynOfferBox|image|category|name|cost|rank|...}} and
// {{SynOfferBoxF|...}} templates (page wikitext via ?action=raw). Platform-free.
export type Ware = [string, string, number, number, string, string?]

// categories the hand copy leaves out: cosmetics, decorations, glyphs, sigils
const SKIP_CATEGORY = /^(Decoration|Captura|Sigil|Glyph|Nursery|Armor|K-Drive)/i
const SKIP_NAME = /(Poster|Sigil|Glyph|Captura| Skin| Scene| Ink|Simulacrum)$/i

// the vendor pages merged into each vendor's list
export const VENDOR_PAGES: Record<string, string[]> = {
  Cavia: ['Bird_3'], // Cavia's vendor
  Entrati: ['Entrati'],
  'Solaris United': ['Solaris_United'],
  Ostron: ['Ostron'],
  'The Quills': ['The_Quills'],
  'Vox Solaris': ['Vox_Solaris_(Syndicate)'],
  NecraLoid: ['Necraloid'],
  'The Hex': ['Amir', 'Eleanor', 'Minerva', 'Quincy', 'Velimir'],
  Nightcap: ['Nightcap']
}
// shortcut: only Nightcap pays in something else than standing, list others here if that changes
export const VENDOR_CURRENCY: Record<string, string> = { Nightcap: 'Fergolyte' }

// the pages' templates: image|category|name|cost|rank, extra named params (blueprint = t) ignored
export function parseWares(wikitext: string, currency?: string): Ware[] {
  const out: Ware[] = []
  const seen = new Set<string>()
  for (const m of wikitext.matchAll(/\{\{SynOfferBoxF?\|([^{}]*)\}\}/g)) {
    const p = m[1].split('|').map((s) => s.trim())
    const name = p[2]
      ?.replace(/<br\s*\/?>.*$/i, '')
      .replace(/\s*\([^)]*\)$/, '')
      .trim()
    const cost = Number((p[3] ?? '').replace(/,/g, ''))
    if (!name || !Number.isFinite(cost) || cost <= 0) continue
    if (SKIP_CATEGORY.test(p[1] ?? '') || SKIP_NAME.test(name) || seen.has(name)) continue
    seen.add(name)
    const rank = Number(/^Rank (\d+)/.exec(p[4] ?? '')?.[1] ?? 0)
    out.push([name, '', cost, rank, p[0], ...(currency ? [currency] : [])] as Ware)
  }
  return out
}

// "Astral Bond" and the wiki's "AstralBond" are the same ware
const norm = (n: string): string => n.toLowerCase().replace(/[^a-z0-9]/g, '')

// per vendor: the parsed list (hand copy's name and `from` for known wares), plus hand-copy wares
// the page lacks (The Hex's decorations live on other pages); no parsed list: the hand copy.
// shortcut: a ware removed from the wiki stays while the hand copy has it; prune the hand copy then
export function mergeWares(
  parsed: Record<string, Ware[]>,
  hand: Record<string, Ware[]>
): Record<string, Ware[]> {
  const out: Record<string, Ware[]> = { ...hand }
  for (const [v, list] of Object.entries(parsed)) {
    if (!list.length) continue
    const known = new Map((hand[v] ?? []).map((w) => [norm(w[0]), w]))
    const merged = list.map((w) => {
      const h = known.get(norm(w[0]))
      return [h?.[0] ?? w[0], h?.[1] ?? '', ...w.slice(2)] as Ware
    })
    const got = new Set(merged.map((w) => norm(w[0])))
    out[v] = [...merged, ...(hand[v] ?? []).filter((w) => !got.has(norm(w[0])))]
  }
  return out
}

const DAY = 24 * 60 * 60 * 1000
// Weekly normally; daily from a game update (new build label) until 5 days after it.
export function wikiWaresDue(now: number, fetchedAt: number, labelChangedAt: number): boolean {
  const age = now - fetchedAt
  if (now - labelChangedAt < 5 * DAY && labelChangedAt > 0) return age >= DAY
  return age >= 7 * DAY
}

// the build label seen last and when it last changed (0 = never changed while watched)
export interface LabelState {
  label: string
  changedAt: number
}
export function noteLabel(prev: LabelState, label: string, now: number): LabelState {
  if (!label || label === prev.label) return prev
  return { label, changedAt: prev.label ? now : 0 } // the very first label is no update
}
