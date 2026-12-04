import { useSyncExternalStore } from 'react'

// One shared price store: cards, the sort and the "load all" button all read from it,
// so a price is only ever requested once.
export type PriceState = PriceResult | 'error'

const MAX_AGE_MS = 10 * 60 * 1000
const prices = new Map<string, PriceState>()
const RETRY_MS = 60 * 1000
const failedAt = new Map<string, number>()
const pending = new Set<string>()
const listeners = new Set<() => void>()
let version = 0
// when each price last changed, so a card can re-render for its own prices only
const changedAt = new Map<string, number>()
let seq = 0
function put(slug: string, v: PriceState): void {
  prices.set(slug, v)
  changedAt.set(slug, ++seq)
}
let timer: ReturnType<typeof setTimeout> | null = null

// Batch UI updates so a burst of arriving prices re-renders at most 4 times a second.
function emit(): void {
  if (timer) return
  timer = setTimeout(() => {
    timer = null
    version++
    listeners.forEach((l) => l())
  }, 250)
}

// A key is a slug, or "slug#rank" for one rank of a mod or arcane.
export const priceKey = (slug: string, rank?: number): string =>
  rank != null ? `${slug}#${rank}` : slug

function load(slug: string, force: boolean): void {
  pending.add(slug)
  const [itemSlug, rank] = slug.split('#')
  window.api
    .getPrice(itemSlug, force, rank !== undefined ? Number(rank) : undefined)
    .then((r) => put(slug, r))
    .catch(() => {
      if (!prices.has(slug)) put(slug, 'error') // keep the last known price
      failedAt.set(slug, Date.now())
    })
    .finally(() => {
      pending.delete(slug)
      emit()
    })
}

// Load every price saved on disk (even old ones) so the list is usable immediately.
export async function seedFromCache(): Promise<void> {
  try {
    for (const r of await window.api.getCachedPrices()) {
      if (!prices.has(r.slug)) put(r.slug, r)
    }
    emit()
  } catch {
    // no saved prices yet
  }
}

// Prices that changed in the shared order cache (any window, any feature) arrive here.
window.api?.onPriceUpdates((list) => {
  for (const r of list) if (!pending.has(r.slug)) put(r.slug, r)
  emit()
})

export function requestPrices(slugs: string[]): void {
  for (const slug of slugs) {
    const cur = prices.get(slug)
    if (pending.has(slug)) continue
    if (cur === 'error' && Date.now() - (failedAt.get(slug) ?? 0) < RETRY_MS) continue
    if (cur && cur !== 'error' && Date.now() - cur.fetchedAt < MAX_AGE_MS) continue
    load(slug, false)
  }
}

export function refreshPrice(slug: string): void {
  prices.delete(slug)
  changedAt.set(slug, ++seq)
  pending.delete(slug)
  load(slug, true)
  emit()
}

const subscribe = (cb: () => void): (() => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
const getPrice = (slug?: string): PriceState | undefined => (slug ? prices.get(slug) : undefined)

export function usePriceStore(): {
  get: (slug?: string) => PriceState | undefined
  version: number
} {
  const v = useSyncExternalStore(subscribe, () => version)
  return { get: (slug) => (slug ? prices.get(slug) : undefined), version: v }
}

// One card's prices: it re-renders when one of `keys` changes, not for every price in the app.
// The getter is the same function every time, so a memo'd card is not redrawn by its page.
export function useOwnPrices(keys: string[]): (slug?: string) => PriceState | undefined {
  useSyncExternalStore(subscribe, () => keys.map((k) => changedAt.get(k) ?? 0).join('|'))
  return getPrice
}
