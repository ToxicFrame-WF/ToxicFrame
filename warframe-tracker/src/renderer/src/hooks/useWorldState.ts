import { useEffect, useState, useSyncExternalStore } from 'react'

// One world-state poll for the whole window: every hook user shares this store and its timer.
let current: WorldState | null = null
let users = 0
let poll: ReturnType<typeof setInterval> | undefined
let atEnd: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function loadWorld(): void {
  window.api
    .getWorldState()
    .then((d) => {
      if (!d || !users) return
      current = d
      listeners.forEach((l) => l())
      // reload as soon as the next cycle (Earth, Vallis, …) ends, so no timer sits at "—"
      const ends = [d.cetus, d.vallis, d.cambion, d.zariman, d.duviri]
        .map((c) => (c ? new Date(c.expiry).getTime() - Date.now() : Infinity))
        .filter((ms) => ms > 0)
      clearTimeout(atEnd)
      const next = Math.min(...ends)
      if (next < 60_000) atEnd = setTimeout(loadWorld, next + 1500)
    })
    .catch(() => {})
}

function subscribeWorld(l: () => void): () => void {
  listeners.add(l)
  if (users++ === 0) {
    loadWorld()
    poll = setInterval(loadWorld, 60_000)
  }
  return () => {
    listeners.delete(l)
    if (--users === 0) {
      clearInterval(poll)
      clearTimeout(atEnd)
    }
  }
}

// World state refreshes every minute (the main process caches it for a minute as well).
export function useWorldState(): WorldState | null {
  return useSyncExternalStore(subscribeWorld, () => current)
}

// Ticks once a second (or every `ms`) so countdowns stay live. Keep it low in the tree: every
// tick redraws the component that calls it.
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

export function timeLeft(expiry: string, now: number): string {
  const ms = new Date(expiry).getTime() - now
  if (!Number.isFinite(ms) || ms <= 0) return '—'
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m ${sec}s`
  return `${m}m ${sec}s`
}

// Arbitration schedule (from browse.wf), re-read every minute so "current" rolls over on the hour.
export function useArbitrations(): ArbitrationInfo | null {
  const [info, setInfo] = useState<ArbitrationInfo | null>(null)
  useEffect(() => {
    let alive = true
    const load = (): void => {
      window.api
        .getArbitrations()
        .then((d) => {
          if (alive) setInfo(d)
        })
        .catch(() => {})
    }
    load()
    const t = setInterval(load, 60_000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])
  return info
}
