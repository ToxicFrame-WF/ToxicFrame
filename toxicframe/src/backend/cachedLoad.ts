// Shared loader for downloaded data kept on disk: parsed copy in memory, a synchronous peek, an
// update event, a saved-format version, one in-flight download, the stale copy kept when a
// download fails, and no new attempt for RETRY_AFTER ms after a failure. A source only supplies
// download + parse (+ readSaved/save for its file).
type MaybeAsync<R> = R | Promise<R>

export const RETRY_AFTER = 60 * 60 * 1000

export interface Saved<T> {
  at: number
  data: T
  v?: number // saved-format version; a file without one counts as version 1
}

export interface CachedLoadOptions<T> {
  download: () => Promise<T> // throws on failure
  readSaved: () => MaybeAsync<Saved<T> | null>
  save: (saved: Saved<T>) => MaybeAsync<void> // must keep `v` in the file
  empty: T // returned when nothing is saved and the download failed
  maxAge: number
  isDue?: (savedAt: number, now: number) => boolean // replaces the maxAge test
  version?: number // saved-format version, default 1; a different saved one is ignored
  retryAfter?: number // default RETRY_AFTER; only for sources that go stale within the hour
  now?: () => number
}

export interface Cache<T> {
  load: () => Promise<T>
  peek: () => T | null // null until a copy is in memory; starts a background load
  onUpdated: (fn: () => void) => void
}

export function cachedLoad<T>(o: CachedLoadOptions<T>): Cache<T> {
  const now = o.now ?? Date.now
  const version = o.version ?? 1
  const listeners: Array<() => void> = []
  let mem: Saved<T> | null = null
  let inflight: Promise<T> | null = null
  let failedAt = -Infinity
  let peekedNull = false // a peek() got null: tell listeners when the saved copy arrives
  const emit = (): void => listeners.forEach((f) => f())
  const load = async (): Promise<T> => {
    if (!mem) {
      const saved = await o.readSaved()
      if (!mem && saved && (saved.v ?? 1) === version) {
        mem = saved // a download may have finished meanwhile
        if (peekedNull) emit()
      }
    }
    if (mem && !(o.isDue ? o.isDue(mem.at, now()) : now() - mem.at >= o.maxAge)) return mem.data
    if (inflight) return inflight
    if (now() - failedAt < (o.retryAfter ?? RETRY_AFTER)) return mem?.data ?? o.empty
    inflight = o
      .download()
      .then(async (data) => {
        // weekly at most, so comparing whole copies is cheap enough; an unchanged download is quiet
        const changed = !mem || JSON.stringify(mem.data) !== JSON.stringify(data)
        mem = { at: now(), data, v: version }
        try {
          await o.save(mem)
        } catch (e) {
          console.error('Could not save downloaded data:', e)
        }
        if (changed) emit()
        return data
      })
      .catch((e) => {
        failedAt = now()
        console.error('Download failed, keeping the old copy:', e)
        return mem?.data ?? o.empty
      })
      .finally(() => (inflight = null))
    return inflight
  }
  return {
    load,
    peek: () => {
      if (!mem) peekedNull = true
      void load()
      return mem?.data ?? null
    },
    onUpdated: (fn) => {
      listeners.push(fn)
    }
  }
}
