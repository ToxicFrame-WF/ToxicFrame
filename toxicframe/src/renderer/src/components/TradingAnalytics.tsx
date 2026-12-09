import { SearchBox as BaseSearchBox } from './SearchBox'
import SortControl from './SortControl'
import { buildLookup, slugForName } from '../../../backend/itemLookupCore'
import NcCard from './NcCard'
import { useEffect, useMemo, useState } from 'react'
import Pic from './Pic'
import { useNow } from '../hooks/useWorldState'
import { useItemMeta } from '../hooks/useItemMeta'
import { usePersisted } from '../hooks/usePersisted'
import { requestPrices, usePriceStore } from '../hooks/priceStore'
import { clock } from '../clock'
import {
  priceOn,
  latestFirst,
  setBreakdown,
  tradeStats,
  netByDay,
  type Breakdown,
  type Flip,
  type Trade
} from '../tradeStats'
import { partPrice } from '../marketTools'
import WikiIcon from './WikiIcon'
import HoverCard from './HoverCard'
import PlatIcon from './PlatIcon'
import ScreenRefresh from './ScreenRefresh'
import { useTradesVersion } from '../hooks/useTradesVersion'

// Trading > Analytics, from the app's trade log (Sold on My Orders and AlecaFrame imports).
// Market activity lives in MarketActivity.tsx and borrows the small parts exported here.

const card = 'rounded-2xl border border-slate-700 bg-slate-800/50'
// category -> wiki picture (names verified 2026-11-24); Other keeps a drawn "?"
const CAT_ICON: Record<string, string> = {
  Sets: 'MarketFancyPrimeVaultIcon(xWhite).png',
  Arcanes: 'IconArcane(xWhite).png',
  Rivens: 'RivenIcon64.png',
  Relics: 'LithRelicIntact.png',
  Mods: 'FindMod(xWhite).png',
  'Prime parts': 'PrimeAccessIcon(xWhite).png'
}
const CATEGORIES = ['Sets', 'Arcanes', 'Other', 'Rivens', 'Relics', 'Mods', 'Prime parts']

// the trades behind one resold item, for its hover card
// a set-from-parts row part by part: the sale split by what each part was worth that day, so a
// bought part shows its own markup and the set premium shows apart from it
function PartSplit({ f, split }: { f: Flip; split: Breakdown }): React.JSX.Element {
  const r = (n: number): string => Math.round(n).toLocaleString()
  const pct = (n: number): string => `${n > 0 ? '+' : ''}${Math.round(n * 100)}%`
  const worth = split.parts.reduce((a, p) => a + p.worth * p.qty, 0)
  const premium = f.sellAvg / worth - 1
  const head = 'text-right text-xs !normal-case !tracking-normal text-slate-400'
  return (
    <div className="mt-3 flex flex-col text-sm !normal-case !tracking-normal">
      <span className="pb-1.5 text-xs text-slate-400">
        Set sold for {r(f.sellAvg)} p, its parts were worth {r(worth)} p together:{' '}
        <b className={premium < 0 ? 'text-rose-300' : 'text-emerald-300'}>{pct(premium)}</b> for
        selling them as a set.
        {split.estimate ? " ~ some prices are this week's (no older data)." : ''}
      </span>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_3rem_3rem_3.5rem] gap-x-3 border-b border-white/10 pb-1">
        <span className="text-xs text-slate-400">Part</span>
        <span className={head}>You</span>
        <span className={head} title="What you paid for one">
          Paid
        </span>
        <span className={head} title="What one sold for on its own, on the sale days">
          Worth
        </span>
        <span className={head} title="Its part of the set's sale price, split by worth">
          Earned
        </span>
      </div>
      {split.parts.map((p) => {
        const each = p.bought ? p.paid / p.bought : undefined
        return (
          <div
            key={p.name}
            className="grid grid-cols-[minmax(0,1fr)_auto_3rem_3rem_3.5rem] items-baseline gap-x-3 border-b border-white/5 py-1"
          >
            <span className="truncate" title={p.name}>
              {p.name.replace(f.name.slice(0, -3), '') || p.name}
              {p.qty > 1 ? ` ×${p.qty}` : ''}
            </span>
            <span className="text-right text-xs text-slate-400">
              {[p.bought && `bought ${p.bought}`, p.farmed && `farmed ${p.farmed}`]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <span className="text-right text-slate-300">{each == null ? '—' : r(each)}</span>
            <span className="text-right text-slate-300">{r(p.worth)}</span>
            <span className="text-right">
              {r(p.share)}
              {each != null && (
                <b
                  className={`block text-xs ${p.share < each ? 'text-rose-300' : 'text-emerald-300'}`}
                  title="Markup on what you paid for this part"
                >
                  {pct(p.share / each - 1)}
                </b>
              )}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function FlipHistory({ f, split }: { f: Flip; split?: Breakdown }): React.JSX.Element {
  const day = (t: number): string =>
    new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short', year: '2-digit' })
  const shown = f.trades.slice(-10)
  // a set row's part buys: name the part without the set's own prefix
  const part = (name: string): string => name.replace(f.name.slice(0, -3), '')
  return (
    <div className="flex flex-col text-sm !normal-case !tracking-normal">
      {shown.map((e, i) => (
        <div
          key={i}
          className="grid grid-cols-[4.5rem_3.25rem_minmax(0,1fr)_3.5rem] items-baseline gap-x-2 border-b border-white/5 py-1.5"
        >
          <span className="text-xs !normal-case !tracking-normal text-slate-400">{day(e.at)}</span>
          <b className={e.type === 'buy' ? 'text-rose-300' : 'text-emerald-300'}>
            {e.type === 'buy' ? 'Bought' : 'Sold'}
          </b>
          <span
            className="truncate text-xs !normal-case !tracking-normal text-slate-400"
            title={e.item}
          >
            ×{e.quantity}
            {e.item ? ` · ${part(e.item)}` : f.parts ? ' · set' : ''}
          </span>
          <span className="text-right font-semibold text-slate-100">
            {Math.round(e.platinum).toLocaleString()} p
          </span>
        </div>
      ))}
      {f.trades.length > shown.length && (
        <span className="pt-1.5 text-xs !normal-case !tracking-normal text-slate-400">
          +{f.trades.length - shown.length} older
        </span>
      )}
      <span className="mt-3 text-xs !normal-case !tracking-normal text-slate-400">
        {f.parts
          ? `Paid ${Math.round(f.buyAvg * f.units)} p for ${f.parts.reduce((a, x) => a + x.units, 0)} bought parts${split ? `, farmed parts worth ${Math.round(split.farmedWorth)} p` : ''}, sold ${f.units} set${f.units === 1 ? '' : 's'} for ${Math.round(f.sellAvg * f.units)} p.`
          : `Profit: ${f.units} bought and sold, ${Math.round(f.buyAvg)} → ${Math.round(f.sellAvg)} p each.`}
      </span>
      {split && <PartSplit f={f} split={split} />}
    </div>
  )
}

function CatIcon({ cat }: { cat: string }): React.JSX.Element {
  const file = CAT_ICON[cat]
  return file ? (
    <WikiIcon file={file} title={cat} color="#cbd5e1" size={18} />
  ) : (
    <span className="w-[18px] text-center text-slate-400">?</span>
  )
}

// AlecaFrame names a trade of several items "First item +N": say so, and keep the
// first item's name for its picture
const bundle = (name: string): { base: string; label: string } => {
  const m = / \+(\d+)$/.exec(name)
  return m
    ? { base: name.slice(0, m.index), label: `${name.slice(0, m.index)} and ${m[1]} more` }
    : { base: name, label: name }
}

export function SearchBox({
  value,
  onChange
}: {
  value?: string
  onChange?: (v: string) => void
}): React.JSX.Element {
  const [own, setOwn] = useState('')
  const query = value ?? own
  const set = onChange ?? setOwn
  return <BaseSearchBox value={query} onChange={set} ariaLabel="Search" />
}

export function Empty({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="border-t border-slate-700 px-5 py-10 text-center text-sm text-slate-300">
      {children}
    </div>
  )
}

export function Plat({ value }: { value: string }): React.JSX.Element {
  return (
    <span className="inline-flex items-center gap-2">
      {value}
      <PlatIcon size={18} />
    </span>
  )
}

// SVG path through the points as a curve that never overshoots them (monotone cubic,
// Fritsch-Carlson): flat stretches stay flat, no invented dips or peaks.
function smooth(p: number[][]): string {
  const n = p.length
  const sec = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]))
  const tan = p.map((_, i) => {
    const a = sec[i - 1] ?? sec[i]
    const b = sec[i] ?? sec[i - 1]
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  let d = `M${p[0][0]},${p[0][1]}`
  for (let i = 0; i < n - 1; i++) {
    const h = (p[i + 1][0] - p[i][0]) / 3
    d += ` C${p[i][0] + h},${p[i][1] + tan[i] * h} ${p[i + 1][0] - h},${p[i + 1][1] - tan[i + 1] * h} ${p[i + 1][0]},${p[i + 1][1]}`
  }
  return d
}

// Cumulative net (line) and platinum traded (bars) per time bucket between from and to.
function NetChart({
  trades,
  from,
  to
}: {
  trades: Trade[]
  from: number
  to: number
}): React.JSX.Element | null {
  const days = useMemo(() => netByDay(trades, from, to), [trades, from, to])
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null)
  const net = days.map((d) => d.net)
  const vol = days.map((d) => d.vol)
  if (!vol.some(Boolean)) return null
  const lo = Math.min(0, ...net)
  const span = Math.max(...net, 0) - lo || 1
  const maxVol = Math.max(...vol) || 1
  const w = 100 / net.length
  const y = (v: number): number => 4 + (1 - (v - lo) / span) * 52
  const day = (t: number): string =>
    new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short', year: '2-digit' })
  const hd = hover ? days[hover.i] : null
  const up = net[net.length - 1] >= 0
  return (
    <>
      <svg
        viewBox="0 0 100 60"
        preserveAspectRatio="none"
        className="h-56 w-full"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          const i = Math.min(
            net.length - 1,
            Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * net.length))
          )
          setHover({ i, x: e.clientX, y: e.clientY })
        }}
        onMouseLeave={() => setHover(null)}
        role="img"
        aria-label={`Net platinum went from 0 to ${Math.round(net[net.length - 1])} in this period`}
      >
        {vol.map((v, i) => (
          <rect
            key={i}
            x={i * w + w * 0.15}
            width={w * 0.7}
            y={60 - (v / maxVol) * 22}
            height={(v / maxVol) * 22}
            fill="rgba(148,163,184,0.18)"
          />
        ))}
        <line
          x1="0"
          x2="100"
          y1={y(0)}
          y2={y(0)}
          stroke="rgba(255,255,255,0.12)"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={smooth(net.map((v, i) => [i * w + w / 2, y(v)]))}
          fill="none"
          stroke={up ? '#3fa9b0' : '#fda4af'}
          strokeWidth="2.5"
          vectorEffect="non-scaling-stroke"
        />
        {hover && (
          <line
            x1={hover.i * w + w / 2}
            x2={hover.i * w + w / 2}
            y1="0"
            y2="60"
            stroke="rgba(111,208,214,0.6)"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      <div className="flex justify-between text-xs !normal-case !tracking-normal text-slate-400">
        <span>{day(days[0].start)}</span>
        <span>{day(days[Math.floor((days.length - 1) / 2)].start)}</span>
        <span>{day(days[days.length - 1].start)}</span>
      </div>
      {hover && hd && (
        <div
          role="tooltip"
          className="nc-dialog-card pointer-events-none fixed z-50 w-64 text-left bg-transparent"
          style={
            hover.x + 16 + 256 > window.innerWidth
              ? { right: window.innerWidth - hover.x + 16, top: hover.y + 16 }
              : { left: hover.x + 16, top: hover.y + 16 }
          }
        >
          <NcCard title={day(hd.start)}>
            <div className="flex flex-col gap-1 p-4 text-sm !normal-case !tracking-normal">
              <div className="nc-name mb-2 text-base font-bold text-white">{day(hd.start)}</div>
              <span className="flex justify-between">
                Net that day
                <Plat
                  value={`${hd.received - hd.spent > 0 ? '+' : ''}${Math.round(hd.received - hd.spent).toLocaleString()}`}
                />
              </span>
              <span className="flex justify-between text-slate-300">
                Received <Plat value={Math.round(hd.received).toLocaleString()} />
              </span>
              <span className="flex justify-between text-slate-300">
                Spent <Plat value={Math.round(hd.spent).toLocaleString()} />
              </span>
              <span className="flex justify-between text-slate-300">
                Trades <b>{hd.trades}</b>
              </span>
            </div>
          </NcCard>
        </div>
      )}
    </>
  )
}

const PERIODS = { week: '7 days', month: '30 days', quarter: '90 days', all: 'All time' } as const
const PERIOD_DAYS = { week: 7, month: 30, quarter: 90, all: 0 }
export type Period = keyof typeof PERIODS

// the Period switch, shown in the screen header next to the page title
export function PeriodSelect({
  value,
  onChange
}: {
  value: Period
  onChange: (p: Period) => void
}): React.JSX.Element {
  return (
    <div className="flex border border-white/15" role="group" aria-label="Period">
      {(Object.keys(PERIODS) as Period[]).map((p) => (
        <button
          key={p}
          onClick={() => onChange(p)}
          aria-pressed={value === p}
          className={`px-4 py-2 text-sm font-semibold ${
            value === p
              ? 'bg-[#3fa9b0]/20 text-[#6fd0d6] shadow-[inset_0_-2px_0_#3fa9b0]'
              : 'nc-quiet text-slate-300 hover:text-white'
          }`}
        >
          {PERIODS[p]}
        </button>
      ))}
    </div>
  )
}
const DAY = 86_400_000
const SHOWN = 10 // ranking rows before "Show all"
const HELD_DAYS = 90 // older purchases were most likely used, not kept to resell
const MIN_SALES = 10 // fewer sales make the busiest time a guess
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function Insight({
  title,
  children
}: {
  title: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <NcCard title={title}>
      <div
        className={`${card} flex h-full flex-col justify-center gap-1 p-4 text-sm !normal-case !tracking-normal`}
      >
        {children}
      </div>
    </NcCard>
  )
}

export function YourTrading({ period }: { period: Period }): React.JSX.Element {
  const [picked, setRanking] = usePersisted<'sales' | 'purchases' | 'partners' | 'flips' | null>(
    'Trading.ranking',
    null
  )
  const tabs = [
    { id: 'flips', label: 'Resold', icon: '⇄' },
    { id: 'sales', label: 'Sales', icon: '↘' },
    { id: 'purchases', label: 'Purchases', icon: '↗' },
    { id: 'partners', label: 'Partners', icon: '♙' }
  ] as const
  const [query, setQuery] = useState('')
  const [sortBy, setSortBy] = useState('platinum')
  const [sortReverse, setSortReverse] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const meta = useItemMeta()
  const prices = usePriceStore()
  const now = useNow(60_000)
  const [tv, refreshTrades] = useTradesVersion()
  const [trades, setTrades] = useState<Trade[]>([])
  useEffect(() => {
    window.api.getTrades().then(setTrades)
  }, [tv])
  const len = PERIOD_DAYS[period] * DAY
  const from = useMemo(
    () => (period === 'all' ? Math.min(now, ...trades.map((t) => t.at)) : now - len),
    [period, now, len, trades]
  )
  // from the market scan: set contents (how many of each part a set needs, Dual Kamas Prime
  // Blade x2) and this week's prices, the fallback for days without price history
  const [market, setMarket] = useState<Pick<MarketStats, 'sets' | 'items'>>({
    sets: {},
    items: {}
  })
  const setParts = market.sets
  // set items' daily prices, to value a trade's parts on its own day
  const [history, setHistory] = useState<Record<string, Record<string, number>>>({})
  useEffect(() => {
    window.api.getMarketStats().then(setMarket)
    window.api.getMarketHistory().then(setHistory)
  }, [])
  const look = useMemo(() => {
    const byId = new Map(Object.values(meta).map((e) => [e.id, e]))
    const need = new Map<string, number>()
    for (const parts of Object.values(setParts))
      for (const p of parts) if (meta[p.slug]) need.set(meta[p.slug].name, p.qty)
    return {
      itemOf: (id: string) => byId.get(id),
      perSet: (part: string) => need.get(part) ?? 1
    }
  }, [meta, setParts])
  const inRange = useMemo(() => trades.filter((t) => t.at >= from), [trades, from])
  const stats = useMemo(() => tradeStats(inRange, look.itemOf, look.perSet), [inRange, look])
  // the period before this one, for the "vs before" line
  const before = useMemo(
    () =>
      period === 'all'
        ? undefined
        : tradeStats(
            trades.filter((t) => t.at >= from - len && t.at < from),
            look.itemOf,
            look.perSet
          ),
    [trades, from, len, period, look]
  )
  // what you hold is about every trade, not the period
  const held = useMemo(
    () =>
      tradeStats(
        trades.filter((t) => t.at >= now - HELD_DAYS * DAY),
        look.itemOf,
        look.perSet
      ).held,
    [trades, look, now]
  )
  // imported trades carry no warframe.market id: find their picture and slug by name
  const lookup = useMemo(() => buildLookup(meta, market.sets), [meta, market.sets])
  const byName = useMemo(
    () => ({
      get: (name: string) => {
        const slug = slugForName(lookup, name)
        return slug && meta[slug] ? { ...meta[slug], slug } : undefined
      }
    }),
    [lookup, meta]
  )
  const heldSlugs = useMemo(() => held.map((h) => byName.get(h.name)?.slug), [held, byName])
  useEffect(() => {
    requestPrices(heldSlugs.filter((s): s is string => !!s))
  }, [heldSlugs])
  // shortcut: unranked price for mods / arcanes bought at a rank, fine for an estimate
  let worth = 0
  let priced = 0
  held.forEach((h, i) => {
    const p = prices.get(heldSlugs[i])
    if (p && p !== 'error' && p.price != null) {
      worth += p.price * h.units
      priced += h.paid
    }
  })

  const ranking = picked ?? (stats.flips.length ? 'flips' : 'sales')
  const fmt = (n: number): string => Math.round(n).toLocaleString()
  const net = stats.received - stats.spent
  const priceTrades = inRange.filter((t) => t.type !== 'trade').length
  // markup = sold / cost - 1, where a set from parts costs the parts you bought plus what the
  // parts you farmed sold for on the sale days (else farmed parts count as free: +400% markups)
  const breakdowns = useMemo(() => {
    const slugOf = (name: string): string => byName.get(name)?.slug ?? ''
    // the sale day's price; this week's when warframe.market has none that old (estimate)
    const price = (name: string, at: number): { v: number; exact: boolean } | undefined => {
      const s = slugOf(name)
      const day = priceOn(history[s], at)
      if (day) return { v: day, exact: true }
      const now = partPrice(market.items[s])
      return now ? { v: now, exact: false } : undefined
    }
    return new Map(
      stats.flips.map((f) => {
        const need = setParts[slugOf(f.name)]?.map((p) => ({
          name: meta[p.slug]?.name ?? p.slug,
          qty: p.qty
        }))
        return [f, setBreakdown(f, need, price)]
      })
    )
  }, [stats, setParts, market, meta, byName, history])
  // what a row's farmed parts were worth: 0 for plain resells, undefined when unknown
  const farmedOf = (f: Flip): number | undefined => (f.parts ? breakdowns.get(f)?.farmedWorth : 0)
  const markup = (f: Flip): number | undefined => {
    const w = farmedOf(f)
    const cost = f.units * f.buyAvg + (w ?? 0)
    return w == null || !cost ? undefined : (f.units * f.sellAvg) / cost - 1
  }
  const setRows = stats.flips.filter((f) => f.parts)
  // rows with a known cost only
  const known = stats.flips.filter((f) => markup(f) != null)
  const flipCost = known.reduce((a, f) => a + f.units * f.buyAvg + farmedOf(f)!, 0)
  const flipMargin = flipCost
    ? known.reduce((a, f) => a + f.units * f.sellAvg, 0) / flipCost - 1
    : undefined
  const setProfit = setRows.reduce((a, f) => a + f.profit, 0)
  const setsSold = setRows.reduce((a, f) => a + f.units, 0)
  const delta = before ? net - (before.received - before.spent) : undefined
  const lastDays = stats.lastAt != null ? Math.floor((now - stats.lastAt) / DAY) : undefined
  const bestFlip = stats.flips[0]

  // categories with any platinum, best net first
  const cats = CATEGORIES.map((label) => ({ label, v: stats.byCategory[label] }))
    .filter((c) => c.v && (c.v.received || c.v.spent))
    .map((c) => ({ ...c, net: c.v!.received - c.v!.spent }))
    .sort((a, b) => b.net - a.net)
  const maxNet = Math.max(1, ...cats.map((c) => Math.abs(c.net)))

  const q = query.trim().toLowerCase()
  const rows = (
    ranking === 'flips'
      ? stats.flips.map((f) => ({
          name: f.name,
          icon: f.icon,
          quantity: f.units,
          platinum: f.profit,
          last: Math.max(0, ...f.trades.map((t) => t.at)),
          f
        }))
      : (ranking === 'sales'
          ? stats.topSales
          : ranking === 'purchases'
            ? stats.topPurchases
            : stats.topPartners
        ).map((r) => ({ ...r, f: undefined }))
  )
    .filter((r) => !q || r.name.toLowerCase().includes(q))
    .sort((a, b) =>
      sortBy === 'latest'
        ? latestFirst(a, b)
        : sortBy === 'quantity'
          ? b.quantity - a.quantity
          : b.platinum - a.platinum
    )
  if (sortReverse) rows.reverse()
  const visible = showAll || q ? rows : rows.slice(0, SHOWN)
  const cols =
    ranking === 'flips'
      ? 'grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_5.5rem_5rem_6rem]'
      : 'grid-cols-[minmax(0,1fr)_7rem_7rem]'
  const small = (
    label: string,
    value: React.ReactNode,
    cls = '',
    title?: string
  ): React.JSX.Element => (
    <div className="flex flex-col gap-0.5" title={title}>
      <span className="text-xs !normal-case !tracking-normal text-slate-400">{label}</span>
      <span className={`text-xl font-bold ${cls}`}>{value}</span>
    </div>
  )
  const sign = (n: number): string => (n > 0 ? '+' : '')

  return (
    <div className="flex flex-col gap-4 p-4 text-slate-100">
      <ScreenRefresh onClick={refreshTrades} title="Reload trades" />
      <div className="grid grid-cols-1 gap-4 min-[1000px]:grid-cols-[22rem_minmax(0,1fr)]">
        <NcCard title={'Net platinum'}>
          <div className={`${card} flex h-full flex-col gap-2 p-5`}>
            <span
              className={`text-5xl font-bold ${net < 0 ? 'text-rose-300' : net > 0 ? 'text-emerald-300' : ''}`}
            >
              <Plat value={`${sign(net)}${fmt(net)}`} />
            </span>
            <span className="text-sm !normal-case !tracking-normal text-slate-300">
              {delta != null
                ? delta === 0
                  ? `Same as the ${PERIODS[period]} before`
                  : `${fmt(Math.abs(delta))} p ${delta > 0 ? 'more' : 'less'} than the ${PERIODS[period]} before`
                : lastDays == null
                  ? 'No trades yet'
                  : lastDays === 0
                    ? 'Last trade today'
                    : `Last trade ${lastDays} day${lastDays === 1 ? '' : 's'} ago`}
            </span>
            <div className="mt-auto grid grid-cols-2 gap-3 pt-4">
              {small('Received', <Plat value={fmt(stats.received)} />)}
              {small('Spent', <Plat value={fmt(stats.spent)} />)}
              {small('Trades', priceTrades)}
              {small(
                'Avg resell markup',
                flipMargin == null ? '—' : `${sign(flipMargin)}${Math.round(flipMargin * 100)}%`,
                (flipMargin ?? 0) < 0 ? 'text-rose-300' : 'text-[#6fd0d6]',
                flipMargin == null
                  ? 'Nothing both bought and sold in this period (or its set contents are not scanned yet)'
                  : 'How much more you sold resold items for than they cost. Sets from parts cost the parts you bought plus what the parts you farmed sold for that day.'
              )}
              {setsSold > 0 && (
                <span className="col-span-2 text-xs !normal-case !tracking-normal text-slate-400">
                  Sets from parts:{' '}
                  <b className={setProfit < 0 ? 'text-rose-300' : 'text-emerald-300'}>
                    {sign(setProfit)}
                    {fmt(setProfit)} p
                  </b>{' '}
                  profit on {setsSold} set{setsSold === 1 ? '' : 's'}
                </span>
              )}
            </div>
          </div>
        </NcCard>
        <NcCard title={'Net over time'}>
          <div className={`${card} flex h-full flex-col justify-center gap-2 p-5`}>
            <div className="flex gap-4 text-xs !normal-case !tracking-normal text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-3 bg-[#3fa9b0]" /> Net, added up
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block size-2 bg-slate-400/30" /> Platinum traded
              </span>
            </div>
            {priceTrades ? (
              <NetChart trades={inRange} from={from} to={now} />
            ) : (
              <div className="py-10 text-center text-sm text-slate-300">
                No trades in this period.
              </div>
            )}
          </div>
        </NcCard>
      </div>

      <div className="grid grid-cols-1 gap-4 min-[900px]:grid-cols-3">
        <Insight title="Best resell">
          {bestFlip ? (
            <>
              <b className="truncate text-base text-slate-100">{bundle(bestFlip.name).label}</b>
              <span className="text-slate-300">
                {bestFlip.parts ? 'Parts' : 'Bought'} {fmt(bestFlip.buyAvg)} p →{' '}
                {bestFlip.parts ? 'set' : 'sold'} {fmt(bestFlip.sellAvg)} p ·{' '}
                <span className={bestFlip.profit < 0 ? 'text-rose-300' : 'text-emerald-300'}>
                  {sign(bestFlip.profit)}
                  {fmt(bestFlip.profit)} p
                </span>
              </span>
            </>
          ) : (
            <span className="text-slate-300">No item you both bought and sold in this period.</span>
          )}
        </Insight>
        <Insight title="Bought, not resold yet">
          {held.length ? (
            <>
              <b className="text-base text-slate-100">
                {held.reduce((a, h) => a + h.units, 0)} items ·{' '}
                {fmt(held.reduce((a, h) => a + h.paid, 0))} p paid in the last {HELD_DAYS} days
              </b>
              <span className="text-slate-300">
                {priced ? (
                  <>
                    Priced ones worth ~{fmt(worth)} p today ·{' '}
                    <span className={worth < priced ? 'text-rose-300' : 'text-emerald-300'}>
                      {sign(worth - priced)}
                      {fmt(worth - priced)} p if sold
                    </span>
                  </>
                ) : (
                  'Loading today’s prices…'
                )}
              </span>
            </>
          ) : (
            <span className="text-slate-300">
              Everything you bought in the last {HELD_DAYS} days has been sold again.
            </span>
          )}
        </Insight>
        <Insight title="Busiest time">
          {stats.busiest && stats.busiest.sales >= MIN_SALES ? (
            <>
              <b className="text-base text-slate-100">
                {WEEKDAYS[stats.busiest.day]} · {clock(stats.busiest.hour * 3600)}–
                {clock(((stats.busiest.hour + 3) % 24) * 3600)}
              </b>
              <span className="text-slate-300">
                {Math.round((stats.busiest.count / stats.busiest.sales) * 100)}% of your sales (
                {stats.busiest.count} of {stats.busiest.sales}) in this period
              </span>
            </>
          ) : (
            <span className="text-slate-300">Needs at least {MIN_SALES} sales in this period.</span>
          )}
        </Insight>
      </div>

      <div className="grid grid-cols-1 gap-4 min-[1200px]:grid-cols-[24rem_minmax(0,1fr)]">
        <NcCard title={'Net by category'}>
          <div className={`${card} flex h-full flex-col gap-3 p-5`}>
            {cats.map((c) => (
              <div
                key={c.label}
                className="grid grid-cols-[7rem_minmax(0,1fr)_6rem] items-center gap-3 text-sm"
              >
                <span className="flex items-center gap-2 font-semibold">
                  <CatIcon cat={c.label} />
                  {c.label}
                </span>
                <span
                  className="h-2 bg-slate-900"
                  title={`Received ${fmt(c.v!.received)} p, spent ${fmt(c.v!.spent)} p`}
                >
                  <span
                    className={`block h-full ${c.net < 0 ? 'bg-rose-300' : 'bg-[#3fa9b0]'}`}
                    style={{ width: `${(Math.abs(c.net) / maxNet) * 100}%` }}
                  />
                </span>
                <span
                  className={`text-right font-semibold ${c.net < 0 ? 'text-rose-300' : 'text-emerald-300'}`}
                >
                  {sign(c.net)}
                  {fmt(c.net)}
                </span>
              </div>
            ))}
            {cats.length ? (
              <span className="mt-auto pt-2 text-xs !normal-case !tracking-normal text-slate-400">
                Red = spent more than earned. Hover for both sides.
              </span>
            ) : (
              <div className="py-10 text-center text-sm text-slate-300">
                No trades in this period.
              </div>
            )}
          </div>
        </NcCard>

        <NcCard title={'Trade breakdown'}>
          <div className={`${card} overflow-hidden`}>
            <div className="flex flex-wrap items-center gap-3 p-4">
              <div className="flex gap-1.5">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      setRanking(t.id)
                      setShowAll(false)
                      setSortBy(t.id === 'partners' ? 'quantity' : 'platinum')
                    }}
                    aria-pressed={ranking === t.id}
                    className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-semibold ${
                      ranking === t.id
                        ? 'border-[#3fa9b0] bg-[#3fa9b0]/20 text-[#6fd0d6]'
                        : 'nc-quiet border-white/15 bg-transparent text-slate-300 hover:text-white'
                    }`}
                  >
                    <span>{t.icon}</span>
                    {t.label}
                  </button>
                ))}
              </div>
              <SearchBox value={query} onChange={setQuery} />
              <SortControl
                reverse={sortReverse}
                onReverse={setSortReverse}
                value={sortBy}
                onChange={setSortBy}
                options={[
                  { value: 'platinum', label: 'Total platinum' },
                  { value: 'quantity', label: ranking === 'partners' ? 'Trades' : 'Quantity' },
                  { value: 'latest', label: 'Latest trade' }
                ]}
              />
            </div>
            <div
              className={`grid ${cols} gap-3 border-t border-slate-700 bg-slate-900/40 px-5 py-2 text-xs text-slate-300`}
            >
              <span>{ranking === 'partners' ? 'Player' : 'Item'}</span>
              {ranking === 'flips' ? (
                <>
                  <span
                    className="text-right"
                    title="Per unit: what you paid (for a set, the parts you bought)"
                  >
                    Paid
                  </span>
                  <span
                    className="text-right"
                    title="Per set: what the parts you farmed sold for on the days you sold the sets"
                  >
                    Farmed worth
                  </span>
                  <span className="text-right">Avg sell</span>
                  <span className="text-right">Markup</span>
                  <span className="text-right">Profit</span>
                </>
              ) : (
                <>
                  <span className="text-right">{ranking === 'partners' ? '' : 'Average'}</span>
                  <span className="text-right">Total</span>
                </>
              )}
            </div>
            <ul>
              {visible.map((t) => {
                const rowCls = `grid ${cols} items-center gap-3 border-t border-slate-700/70 px-5 py-2 text-sm`
                const m = t.f && markup(t.f)
                const cells = (
                  <>
                    <span className="flex min-w-0 items-center gap-2.5">
                      {ranking !== 'partners' && (
                        <Pic
                          src={t.icon ?? byName.get(bundle(t.name).base)?.icon ?? ''}
                          size={24}
                          letter={t.name[0]}
                        />
                      )}
                      <span className="truncate font-semibold" title={t.name}>
                        {ranking === 'partners' ? t.name : bundle(t.name).label}
                      </span>
                      {t.f?.parts && (
                        <span className="shrink-0 border border-[#3fa9b0]/50 px-1 text-xs text-[#6fd0d6]">
                          from parts
                        </span>
                      )}
                      <span className="shrink-0 text-slate-400">
                        {ranking === 'partners'
                          ? `${t.quantity} trade${t.quantity === 1 ? '' : 's'}`
                          : `×${t.quantity}`}
                      </span>
                    </span>
                    {t.f ? (
                      <>
                        <span className="text-right text-slate-300">{fmt(t.f.buyAvg)}</span>
                        <span
                          className="text-right text-slate-300"
                          title={
                            !t.f.parts
                              ? undefined
                              : farmedOf(t.f) == null
                                ? 'Unknown: the set contents or a part price are not scanned yet'
                                : breakdowns.get(t.f)?.estimate
                                  ? "~ some prices are this week's: warframe.market keeps 90 days"
                                  : 'At the prices on the days the sets sold'
                          }
                        >
                          {t.f.parts
                            ? farmedOf(t.f) == null
                              ? '?'
                              : `${breakdowns.get(t.f)?.estimate ? '~' : ''}${fmt(farmedOf(t.f)! / t.f.units)}`
                            : '—'}
                        </span>
                        <span className="text-right text-slate-300">{fmt(t.f.sellAvg)}</span>
                        <span
                          className={`text-right ${(m ?? 0) < 0 ? 'text-rose-300' : 'text-[#6fd0d6]'}`}
                        >
                          {m == null ? '—' : `${sign(m)}${Math.round(m * 100)}%`}
                        </span>
                      </>
                    ) : (
                      <span className="text-right text-slate-300">
                        {ranking === 'partners' ? '' : `${fmt(t.platinum / t.quantity)} each`}
                      </span>
                    )}
                    <span
                      className={`text-right font-semibold ${t.f ? (t.platinum < 0 ? 'text-rose-300' : 'text-emerald-300') : ''}`}
                    >
                      <Plat value={fmt(t.platinum)} />
                    </span>
                  </>
                )
                return t.f ? (
                  <HoverCard
                    key={t.name}
                    title={bundle(t.name).label}
                    side="cursor"
                    content={<FlipHistory f={t.f} split={breakdowns.get(t.f)} />}
                    className={rowCls}
                  >
                    {cells}
                  </HoverCard>
                ) : (
                  <li key={t.name} className={rowCls}>
                    {cells}
                  </li>
                )
              })}
            </ul>
            {rows.length > visible.length && (
              <button
                onClick={() => setShowAll(true)}
                className="nc-quiet w-full border-t border-slate-700 py-2.5 text-sm text-[#6fd0d6] hover:text-white"
              >
                Show all {rows.length}
              </button>
            )}
            {rows.length === 0 && (
              <Empty>
                {q
                  ? 'Nothing matches that search.'
                  : ranking === 'partners'
                    ? 'No partners yet. Import an AlecaFrame export in Settings to fill this.'
                    : ranking === 'flips'
                      ? 'No item you both bought and sold in this period.'
                      : trades.length
                        ? 'No trades in this period.'
                        : 'No trades recorded yet. Press Sold on My Orders to record one.'}
              </Empty>
            )}
          </div>
        </NcCard>
      </div>
    </div>
  )
}
