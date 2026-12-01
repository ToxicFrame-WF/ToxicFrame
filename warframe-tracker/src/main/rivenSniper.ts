import { platform } from './platform/platform'
import { getNotifyConfig, notify, setNotifyConfig, validWebhook } from './notify'
import { searchAuctions, type Listing } from './rivenSearch'
import type { Filter } from '../renderer/src/rivenFilter'
import { newHits } from '../renderer/src/rivenFair'
import { migratePlans } from '../renderer/src/rivenPlan'

// Riven sniper: saved alerts (weapon + Finder filter + optional "x% under fair" threshold), polled in
// the background one weapon at a time, at least 60 s apart per weapon, through searchAuctions (and
// so the shared warframe.market rate limit). Each auction id is announced once; only online / in-game
// sellers count. A new alert's first poll only marks what is already listed as seen.
export interface Alert {
  id: string
  name: string
  slug: string
  filter: Filter
  minDeal?: number // percent under the fair price, undefined = off
  paused: boolean // Snipe switch is off
  use: boolean // Use for rolling: the overlay follows this plan (one per weapon)
  negs: string[] // accepted negative wfm slugs (empty = any)
  minRoll?: number // percent, average roll strength of the wanted stats
  seeded: boolean
  lastPoll?: number
  lastHit?: { at: number; text: string }
  error?: string
}
interface Saved {
  alerts: Alert[]
  seen: string[]
  webhook: string
  v?: number
}
const MAX_SEEN = 2000
const MAX_PER_POLL = 5
let state: Saved | null = null
let loading: Promise<Saved> | null = null
const file = (): string => platform().dataPath('riven-sniper.json')

async function backup(text: string): Promise<void> {
  try {
    await platform().writeTextAtomic(`${file()}.bak`, text)
  } catch (e) {
    console.warn('sniper backup failed:', e)
  }
}

// Loads once; every caller awaits it so no save can run before the saved file was read.
function load(): Promise<Saved> {
  return (loading ??= (async () => {
    let text: string | null = null
    try {
      text = await platform().readText(file())
    } catch (e) {
      console.warn('sniper file unreadable:', e)
    }
    const s: Saved = { alerts: [], seen: [], webhook: '', v: 2 }
    state = s
    if (text !== null) {
      try {
        const { state: m, changed } = migratePlans(JSON.parse(text))
        state = m as unknown as Saved
        if (changed) await backup(text) // alerts became plans: keep the old file
      } catch {
        await backup(text) // corrupt: keep it before the next save overwrites
        state = s
      }
    }
    // the sniper used to have its own webhook; it now goes through Settings > Notifications
    if (state.webhook) {
      if (!validWebhook(getNotifyConfig().webhook) && validWebhook(state.webhook))
        setNotifyConfig({ webhook: state.webhook, routes: { sniper: { discord: true } } })
      state.webhook = ''
    }
    save()
    return state
  })())
}
let writing: Promise<void> = Promise.resolve()
function save(): void {
  const text = JSON.stringify(state)
  writing = writing
    .then(() => platform().writeTextAtomic(file(), text))
    .catch((e) => console.warn('sniper not saved:', e))
}

export type PlanPatch = Partial<
  Pick<Alert, 'paused' | 'minDeal' | 'use' | 'negs' | 'minRoll' | 'filter'>
>

// one rolling plan per weapon
function setUse(s: Saved, a: Alert, on: boolean): void {
  if (on) for (const x of s.alerts) if (x.slug === a.slug) x.use = false
  a.use = on
}
// sync for the overlay: undefined until the sniper file has loaded (startSniper loads it at launch)
export const rollingPlan = (slug: string): Alert | undefined =>
  state?.alerts.find((x) => x.slug === slug && x.use)

async function pollOne(): Promise<void> {
  const s = await load()
  const due = s.alerts.filter((a) => !a.paused && Date.now() - (a.lastPoll ?? 0) >= 60_000)
  if (!due.length) return
  const slug = due.sort((a, b) => (a.lastPoll ?? 0) - (b.lastPoll ?? 0))[0].slug
  const mine = s.alerts.filter((x) => x.slug === slug && !x.paused)
  let list: Listing[]
  try {
    list = await searchAuctions(slug)
  } catch (e) {
    for (const a of mine) {
      a.lastPoll = Date.now()
      a.error = e instanceof Error ? e.message : 'Request failed'
    }
    return save()
  }
  const seen = new Set(s.seen)
  const added: string[] = []
  for (const a of mine) {
    a.lastPoll = Date.now()
    a.error = undefined
    const hits = newHits(a, list, seen) // every alert sees the original set, not other alerts' hits
    hits.forEach((h) => added.push(h.id))
    if (!a.seeded) {
      a.seeded = true
      continue
    }
    for (const h of hits.slice(0, MAX_PER_POLL)) {
      const text = `${h.price}p ${h.name}: ${h.attrs.map((x) => (x.positive ? '+' : '-') + x.name).join(', ')} (${h.seller})`
      a.lastHit = { at: Date.now(), text }
      notify({
        kind: 'sniper',
        title: `Riven sniper: ${a.name}`,
        body: text,
        discord: `**Riven sniper: ${a.name}**\n${text}\n${h.url}`,
        onClick: () => {
          platform().focusMain()
          platform().emit('nav:page', 'rivens-sniper')
        }
      })
    }
  }
  added.forEach((id) => seen.add(id))
  s.seen = [...seen].slice(-MAX_SEEN) // a Set keeps insertion order: the oldest ids go
  save()
}

export function startSniper(): void {
  let busy = false
  setInterval(() => {
    if (busy) return
    busy = true
    pollOne()
      .catch((e) => console.warn('sniper poll failed:', e))
      .finally(() => (busy = false))
  }, 10_000)
  void load() // so rollingPlan() works from the start
}

export async function sniperList(): Promise<{ alerts: Alert[] }> {
  return { alerts: (await load()).alerts }
}

export async function sniperAdd(
  a: Pick<Alert, 'name' | 'slug' | 'filter' | 'minDeal'> &
    Partial<Pick<Alert, 'negs' | 'minRoll' | 'use'>>
): Promise<boolean> {
  if (!/^[a-z0-9_]+$/.test(String(a?.slug)) || !a.filter) return false
  const s = await load()
  const alert: Alert = {
    id: `${Date.now()}${Math.random().toString(36).slice(2, 6)}`,
    name: String(a.name).slice(0, 80),
    slug: a.slug,
    filter: a.filter,
    minDeal: Number(a.minDeal) > 0 ? Number(a.minDeal) : undefined,
    negs: Array.isArray(a.negs) ? a.negs.map(String) : [],
    minRoll: Number(a.minRoll) > 0 ? Number(a.minRoll) : undefined,
    use: false,
    paused: false,
    seeded: false
  }
  s.alerts.push(alert)
  if (a.use) setUse(s, alert, true)
  save()
  return true
}

export async function sniperUpdate(id: string, p: PlanPatch): Promise<void> {
  const s = await load()
  const a = s.alerts.find((x) => x.id === id)
  if (!a) return
  if (typeof p.paused === 'boolean') a.paused = p.paused
  if (typeof p.use === 'boolean') setUse(s, a, p.use)
  if (Array.isArray(p.negs)) a.negs = p.negs.map(String)
  if (p.minRoll !== undefined) a.minRoll = Number(p.minRoll) > 0 ? Number(p.minRoll) : undefined
  if (p.filter) {
    a.filter = p.filter
    a.seeded = false // a changed filter would otherwise announce everything already listed
  }
  if (p.minDeal !== undefined) a.minDeal = Number(p.minDeal) > 0 ? Number(p.minDeal) : undefined
  save()
}

export async function sniperDelete(id: string): Promise<void> {
  const s = await load()
  s.alerts = s.alerts.filter((x) => x.id !== id)
  save()
}
