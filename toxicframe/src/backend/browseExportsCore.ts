// One copy of each browse.wf export file: downloaded at most once per MAX_AGE, kept raw on disk, one
// shared download per file. After MAX_AGE a conditional request (ETag) checks if it really changed.
// `version` names the content (the ETag), so data derived from a file can tell when to rebuild.
// Electron-free: the outside world comes in through Deps (see browseExports.ts).
export interface ExportMeta {
  at: number // last time the file was confirmed current
  version: string
}
export type Fetched = { notModified: true } | { text: string; etag: string | null }
export interface ExportDeps {
  fetch: (name: string, etag?: string) => Promise<Fetched> // throws on failure
  readMeta: (name: string) => ExportMeta | null | Promise<ExportMeta | null>
  readText: (name: string) => string | Promise<string> // the raw file, throws when missing
  write: (name: string, text: string | null, meta: ExportMeta) => void | Promise<void> // null text = keep the file
  now?: () => number
  maxAge?: number
  backoff?: number
}

// browse.wf's stand-in for arcanes that have no picture of their own yet (codexSecret ones such as
// Akimbo Slip Shot): every one shares it, so it is no picture of the item. Other sources do better.
export const isPlaceholderIcon = (icon: string): boolean => /\/ArcaneProjectionCT\.png$/.test(icon)

export const EXPORT_MAX_AGE = 7 * 24 * 60 * 60 * 1000
const EXPORT_BACKOFF = 10 * 60 * 1000 // after a failed download

export function createExportStore(d: ExportDeps): {
  ensure: (name: string) => Promise<string>
  read: <T = any>(name: string) => Promise<T> // eslint-disable-line @typescript-eslint/no-explicit-any
} {
  const now = d.now ?? Date.now
  const maxAge = d.maxAge ?? EXPORT_MAX_AGE
  const backoff = d.backoff ?? EXPORT_BACKOFF
  const inflight = new Map<string, Promise<string>>()
  const failedAt = new Map<string, number>()

  async function refresh(name: string, meta: ExportMeta | null): Promise<string> {
    try {
      const got = await d.fetch(name, meta?.version)
      if ('notModified' in got && meta) {
        await d.write(name, null, { at: now(), version: meta.version })
        return meta.version
      }
      if ('notModified' in got) throw new Error(`${name}: 304 without a saved copy`)
      if (!got.text.trimStart().startsWith('{')) throw new Error(`${name}: not JSON`)
      const version = got.etag ?? String(now())
      await d.write(name, got.text, { at: now(), version })
      return version
    } catch (e) {
      failedAt.set(name, now())
      if (meta) {
        console.error(`Could not refresh ${name}, keeping the old copy:`, e)
        return meta.version
      }
      throw e
    }
  }

  const ensure = async (name: string): Promise<string> => {
    const meta = await d.readMeta(name)
    if (meta && now() - meta.at < maxAge) return Promise.resolve(meta.version)
    const running = inflight.get(name)
    if (running) return running
    if (now() - (failedAt.get(name) ?? -Infinity) < backoff)
      return meta
        ? Promise.resolve(meta.version)
        : Promise.reject(new Error(`${name}: download failed`))
    const p = refresh(name, meta).finally(() => inflight.delete(name))
    inflight.set(name, p)
    return p
  }

  // parsed fresh on every call and not kept: callers cut it down and let it go
  return {
    ensure,
    read: async (name) => {
      await ensure(name)
      return JSON.parse(await d.readText(name))
    }
  }
}
