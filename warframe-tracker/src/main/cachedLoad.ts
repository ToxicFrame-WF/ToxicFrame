// Shared loader for downloaded data kept on disk: parsed copy in memory, one in-flight download,
// the stale copy kept when a download fails, and no new attempt for `backoff` ms after a failure.
export interface CachedLoadOptions<T> {
  download: () => Promise<T> // throws on failure
  readSaved: () => { at: number; data: T } | null
  save: (saved: { at: number; data: T }) => void
  empty: T // returned when nothing is saved and the download failed
  maxAge: number
  backoff: number
  now?: () => number
}

export function cachedLoad<T>(o: CachedLoadOptions<T>): () => Promise<T> {
  const now = o.now ?? Date.now
  let mem: { at: number; data: T } | null = null
  let inflight: Promise<T> | null = null
  let failedAt = -Infinity
  return async () => {
    mem ??= o.readSaved()
    if (mem && now() - mem.at < o.maxAge) return mem.data
    if (inflight) return inflight
    if (now() - failedAt < o.backoff) return mem?.data ?? o.empty
    inflight = o
      .download()
      .then((data) => {
        mem = { at: now(), data }
        try {
          o.save(mem)
        } catch (e) {
          console.error('Could not save downloaded data:', e)
        }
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
}
