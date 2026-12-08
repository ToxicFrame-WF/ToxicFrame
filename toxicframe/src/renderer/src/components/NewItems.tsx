import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useInventory } from '../hooks/useInventory'
import { useInventoryItems, type InvRow } from '../hooks/useInventoryItems'
import { requestPrices, usePriceStore } from '../hooks/priceStore'
import { usePersisted } from '../hooks/usePersisted'
import { useSettings } from '../settings'
import {
  lowerBaseline,
  newCopies,
  newItemHidden,
  seedBaseline,
  seedRivens,
  KUVA_RESOURCE,
  ownedCounts,
  resourceGainText,
  resourceSub,
  resourceTracked,
  RIVEN_MARK,
  shardSub,
  type Counts
} from '../newItems'
import * as cache from '../apiCache'
import { parseRivens, rivenName, type Riven } from '../rivens'
import { ownedWeapons, rivenView, weaponLookup } from '../rivenView'
import { veiledSlug } from '../veiledRiven'
import { useItemMeta } from '../hooks/useItemMeta'
import GradeBadge from './GradeBadge'
import NcCard from './NcCard'
import Pic from './Pic'
import WikiIcon from './WikiIcon'
import PlatIcon from './PlatIcon'
import DucatIcon from './DucatIcon'

const rivenRow = (
  group: string
): { kind: string; name: string; isPrime: boolean; group: string } => ({
  kind: 'riven',
  name: 'Riven',
  isPrime: false,
  group
})
type VeiledRow = { type: string; slug?: string; image?: string; count: number; extra: number }

// After a mission (each fresh inventory load), tradable items that gained copies show up in a
// small "N new items found" toast (bottom left, stays until "Mark as seen"); "Review items"
// opens the list with their value.
export default function NewItems(): React.JSX.Element | null {
  const inv = useInventory()
  const items = useInventoryItems()
  const { get } = usePriceStore()
  const [baseline, setBaseline] = usePersisted<Counts | null>('newItems.baseline', null)
  const [open, setOpen] = useState(false)
  const { newItemsHidden: hidden, newItemsResourceOnly: only } = useSettings()
  const [catalog, setCatalog] = useState<ResourceMeta[] | null>(null)
  useEffect(() => {
    void cache.resourceCatalog().then(setCatalog)
  }, [])
  const resources = useMemo(() => {
    const all: (ResourceMeta | typeof KUVA_RESOURCE)[] = catalog ?? []
    const list = all.some((r) => r.uniqueName === KUVA_RESOURCE.uniqueName)
      ? all
      : [...all, KUVA_RESOURCE]
    return list.map((r) => ({
      key: r.uniqueName,
      name: r.name,
      image: r.image,
      fallback: 'imageFallback' in r ? r.imageFallback : undefined,
      sub: resourceSub(r.type)
    }))
  }, [catalog])
  const [shardDefs, setShardDefs] = useState<Awaited<ReturnType<typeof cache.archonShards>>>([])
  useEffect(() => {
    void cache.archonShards().then(setShardDefs)
  }, [])
  const shards = useMemo(
    () =>
      shardDefs.flatMap((s) =>
        [false, true].map((t) => {
          const v = t ? s.tauforged : s.regular
          return {
            key: v.uniqueName,
            name: `${t ? 'Tauforged ' : ''}${s.color} Archon Shard`,
            image: v.image,
            sub: shardSub(s.color, t)
          }
        })
      ),
    [shardDefs]
  )

  const rows = useMemo(() => {
    const all = [...items.relics, ...items.mods, ...items.arcanes, ...items.parts, ...items.misc]
    return all.filter((r) => r.tradable && r.count > 0)
  }, [items])
  const misc = inv.data?.raw?.MiscItems
  const { unveiled, veiled } = useMemo(() => parseRivens(inv.data?.raw ?? {}), [inv.data])
  const meta = useItemMeta() // veiled riven pictures: warframe.market's item icons
  const current = useMemo(() => {
    const owned = ownedCounts(misc)
    const res = resources.map((x) => [x.key, owned.get(x.key) ?? 0])
    // shard stacks, kept at 0 so a first gain still shows
    const shardCounts = shards.map((s) => [s.key, owned.get(s.key) ?? 0])
    return Object.fromEntries([
      ...rows.map((r) => [r.key, r.count]),
      ...res,
      ...shardCounts,
      [RIVEN_MARK, 1],
      ...veiled.map((v) => [`riven:veiled:${v.type}`, v.count]),
      ...unveiled.map((r) => [`riven:${r.id}`, 1])
    ]) as Counts
  }, [rows, misc, veiled, unveiled, shards, resources])
  // shards seed like resources: key by key, once (lowerBaseline keeps their keys even at 0)
  const seedKeys = [...resources.map((x) => x.key), ...shards.map((s) => s.key)]
  const seeded = (b: Counts): Counts => seedRivens(seedBaseline(b, current, seedKeys), current)
  // wait for the resource catalogue: lowerBaseline would drop resource keys it does not know yet
  const fresh = items.ready && !!inv.data && !inv.fromCache && catalog !== null
  const loadedAt = inv.data?.fetchedAt ?? 0

  // first fresh load: everything owned is the starting point, nothing is "new"; later loads only
  // lower the baseline for copies that are gone (sold, traded, used)
  useEffect(() => {
    if (!fresh) return
    setBaseline((b) => (b ? lowerBaseline(seeded(b), current) : current))
  }, [fresh, loadedAt, shards, resources]) // eslint-disable-line react-hooks/exhaustive-deps

  // the cached inventory is the last fresh load, so unseen items survive an app restart
  const added = baseline && items.ready && inv.data ? newCopies(seeded(baseline), current) : {}
  const list: (InvRow & { extra: number })[] = rows
    .filter((r) => added[r.key] && !newItemHidden(hidden, r))
    .map((r) => ({ ...r, extra: added[r.key] }))
  const plat = (r: InvRow): number | null => {
    const p = r.slug ? get(r.slug) : undefined
    return p && p !== 'error' ? p.price : null
  }
  const veiledList = veiled
    .map((v) => ({
      type: v.type,
      slug: veiledSlug(v.type),
      image: meta[veiledSlug(v.type) ?? '']?.icon,
      count: v.count,
      extra: added[`riven:veiled:${v.type}`] ?? 0
    }))
    .filter((v) => v.extra && !newItemHidden(hidden, rivenRow('Veiled')))
  const unveiledList = unveiled.filter(
    (r) => added[`riven:${r.id}`] && !newItemHidden(hidden, rivenRow('Unveiled'))
  )
  const vPrice = (slug?: string): number | null => {
    const p = slug ? get(slug) : undefined
    return p && p !== 'error' ? p.price : null
  }
  useEffect(() => {
    if (open)
      requestPrices([
        ...list.flatMap((r) => (r.slug ? [r.slug] : [])),
        ...veiledList.flatMap((v) => (v.slug ? [v.slug] : []))
      ])
  }, [open, list.length, veiledList.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const resList = resources
    .filter(
      (x) =>
        added[x.key] &&
        resourceTracked(only, x.key) &&
        !newItemHidden(hidden, { kind: 'resource', name: x.name, isPrime: false, group: x.sub })
    )
    .map((x) => ({ ...x, extra: added[x.key] }))
    .sort((a, b) => b.extra - a.extra)
  const shardList = shards
    .filter(
      (s) =>
        added[s.key] &&
        !newItemHidden(hidden, { kind: 'shard', name: s.name, isPrime: false, group: s.sub })
    )
    .map((s) => ({ ...s, extra: added[s.key] }))
  if (
    !list.length &&
    !resList.length &&
    !veiledList.length &&
    !unveiledList.length &&
    !shardList.length
  )
    return null
  const gained = resourceGainText(resList)
  const copies =
    list.reduce((n, r) => n + r.extra, 0) +
    veiledList.reduce((n, v) => n + v.extra, 0) +
    unveiledList.length +
    shardList.reduce((n, s) => n + s.extra, 0)
  const markSeen = (): void => {
    setBaseline(current)
    setOpen(false)
  }

  return (
    <>
      {!open && (
        <div className="nc-pop fixed bottom-4 left-4 z-[55] flex items-center gap-3 rounded-lg border border-violet-400/50 bg-slate-900 px-4 py-3 shadow-2xl">
          {/* the game's own "new item" marker */}
          <span className="text-violet-300">
            <WikiIcon
              file="IconIOSNewItem(xWhite).png"
              title="New Items"
              color="currentColor"
              size={26}
            />
          </span>
          <div>
            <div className="font-semibold">
              {copies ? `${copies} New Item${copies === 1 ? '' : 's'} Found` : 'Resources Gained'}
            </div>
            {gained && <div className="text-sm text-slate-300">{gained}</div>}
            <button
              onClick={() => setOpen(true)}
              className="text-sm text-violet-300 hover:text-violet-200"
            >
              Review Items →
            </button>
          </div>
        </div>
      )}
      {open && (
        <ReviewDialog
          list={list}
          resList={resList}
          shardList={shardList}
          veiledList={veiledList}
          unveiledList={unveiledList}
          vPrice={vPrice}
          copies={copies}
          plat={plat}
          onLater={() => setOpen(false)}
          onSeen={markSeen}
        />
      )}
    </>
  )
}

function ReviewDialog({
  list,
  resList,
  shardList,
  veiledList,
  unveiledList,
  vPrice,
  copies,
  plat,
  onLater,
  onSeen
}: {
  list: (InvRow & { extra: number })[]
  resList: { key: string; name: string; image?: string; fallback?: string; extra: number }[]
  shardList: { key: string; name: string; image?: string; extra: number }[]
  veiledList: VeiledRow[]
  unveiledList: Riven[]
  vPrice: (slug?: string) => number | null
  copies: number
  plat: (r: InvRow) => number | null
  onLater: () => void
  onSeen: () => void
}): React.JSX.Element {
  const [weapons, setWeapons] = useState<Map<string, MasteryItem>>(new Map())
  const [rules, setRules] = useState<Record<string, { good: string[]; neg: string[] }>>({})
  const [rdata, setRdata] = useState<Awaited<ReturnType<typeof window.api.getRivenData>>>({
    values: {},
    affix: {}
  })
  const inv = useInventory()
  useEffect(() => {
    void cache.masteryCatalog().then((c) => setWeapons(weaponLookup(c.items)))
    void cache.rivenGrades().then(setRules)
    void cache.rivenData().then(setRdata)
  }, [])
  const owned = useMemo(() => ownedWeapons(inv.data?.raw ?? {}), [inv.data])
  const { shownName, gradeOf } = rivenView(weapons, owned, rules)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onLater()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onLater])
  // value of the new copies only
  const value =
    list.reduce((n, r) => n + (plat(r) ?? 0) * r.extra, 0) +
    veiledList.reduce((n, v) => n + (vPrice(v.slug) ?? 0) * v.extra, 0)
  const ducats = list.reduce((n, r) => n + (r.ducats ?? 0) * r.extra, 0)
  const btn = 'rounded-lg border px-4 py-2 text-sm font-semibold'
  return createPortal(
    <section
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-6"
      onClick={onLater}
    >
      <div
        role="dialog"
        aria-label="New Items Found"
        onClick={(e) => e.stopPropagation()}
        className="nc-dialog-card flex max-h-[80vh] w-full max-w-4xl flex-col rounded-lg bg-[#1b1e2b] text-slate-100"
      >
        <NcCard title="New Items Found" className="min-h-0 flex-1">
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center gap-6 border-b border-slate-700 p-5">
              <div className="mr-auto">
                <div className="text-lg font-bold">
                  {copies ? `${copies} New Item${copies === 1 ? '' : 's'}` : 'Resources Gained'}
                </div>
                <div className="text-sm text-slate-400">
                  {list.length + veiledList.length + unveiledList.length} Different Item
                  {list.length + veiledList.length + unveiledList.length === 1 ? '' : 's'}
                </div>
              </div>
              <Total
                icon={<PlatIcon size={26} />}
                label="Estimated Value"
                value={Math.round(value)}
              />
              <Total icon={<DucatIcon size={26} />} label="Ducats" value={ducats} />
            </div>
            <div className="grid min-h-0 grid-cols-[repeat(auto-fill,minmax(22rem,1fr))] content-start gap-3 overflow-y-auto p-5">
              {list.map((r) => {
                const p = plat(r)
                return (
                  <div
                    key={r.key}
                    className="flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900/60 p-3"
                  >
                    <span className="relative shrink-0">
                      <Pic src={r.image} size={48} letter={r.name[0]} />
                      <span className="absolute -bottom-1 -right-1 rounded bg-slate-950 px-1 text-[10px] font-bold">
                        x{r.count}
                      </span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{r.name}</div>
                      <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
                        <span className="rounded border border-emerald-400/50 px-1.5 text-emerald-300">
                          +{r.extra} New
                        </span>
                        {r.isPrime && (
                          <span className="rounded border border-slate-600 px-1.5 text-slate-300">
                            {r.vaulted ? 'Vaulted' : 'Unvaulted'}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="flex items-center gap-2 text-sm font-semibold">
                        {p != null && (
                          <span className="flex items-center gap-1">
                            {Math.round(p)}
                            <PlatIcon size={13} />
                          </span>
                        )}
                        {r.ducats ? (
                          <span className="flex items-center gap-1 text-amber-300">
                            {r.ducats}
                            <DucatIcon size={13} />
                          </span>
                        ) : null}
                      </span>
                      {r.slug && (
                        <button
                          onClick={() =>
                            window.dispatchEvent(
                              new CustomEvent('toxicframe:compare', {
                                detail: { slug: r.slug, rank: r.rank }
                              })
                            )
                          }
                          className="rounded-lg border border-slate-600 px-2.5 py-1 text-xs hover:bg-slate-800"
                        >
                          Trade →
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
              {veiledList.map((v) => {
                const p = vPrice(v.slug)
                return (
                  <div
                    key={v.type}
                    className="flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900/60 p-3"
                  >
                    <span className="relative shrink-0">
                      <Pic src={v.image} size={48} letter="R" />
                      <span className="absolute -bottom-1 -right-1 rounded bg-slate-950 px-1 text-[10px] font-bold">
                        x{v.count}
                      </span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{v.type} riven (veiled)</div>
                      <span className="mt-1 inline-block rounded border border-emerald-400/50 px-1.5 text-xs text-emerald-300">
                        +{v.extra} New
                      </span>
                    </div>
                    {p != null && (
                      <span className="flex items-center gap-1 text-sm font-semibold">
                        {Math.round(p)}
                        <PlatIcon size={13} />
                      </span>
                    )}
                  </div>
                )
              })}
              {unveiledList.map((r) => {
                const g = gradeOf(r)
                return (
                  <div
                    key={r.id}
                    className="flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900/60 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">
                        {rivenName(r, rdata.affix) ?? `${r.type} riven`}
                      </div>
                      <div className="truncate text-xs text-slate-400">{shownName(r)}</div>
                      <span className="mt-1 inline-block rounded border border-emerald-400/50 px-1.5 text-xs text-emerald-300">
                        +1 New
                      </span>
                    </div>
                    {g && <GradeBadge grade={g} />}
                  </div>
                )
              })}
              {[
                ...shardList.map((s) => ({ ...s, src: s.image ?? '', fallback: undefined })),
                ...resList.map((x) => ({ ...x, src: x.image ?? '' }))
              ].map((x) => (
                <div
                  key={x.key}
                  className="flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900/60 p-3"
                >
                  <Pic src={x.src} fallback={x.fallback} size={48} letter={x.name[0]} />
                  <div className="min-w-0 flex-1 truncate font-semibold">{x.name}</div>
                  <span className="rounded border border-emerald-400/50 px-1.5 text-xs text-emerald-300">
                    +{x.extra.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-700 p-4">
              <button onClick={onLater} className={`${btn} border-slate-600 hover:bg-slate-800`}>
                Continue Later
              </button>
              <button
                autoFocus
                onClick={onSeen}
                className={`${btn} border-violet-400/70 bg-violet-600 text-white hover:bg-violet-500`}
              >
                ✓ Mark as Seen
              </button>
            </div>
          </div>
        </NcCard>
      </div>
    </section>,
    document.querySelector('main') ?? document.body
  )
}

function Total({
  icon,
  label,
  value
}: {
  icon: React.ReactNode
  label: string
  value: number
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-2">
      {icon}
      <div>
        <div className="text-xs text-slate-400">{label}</div>
        <div className="text-xl font-bold">{value.toLocaleString()}</div>
      </div>
    </div>
  )
}
