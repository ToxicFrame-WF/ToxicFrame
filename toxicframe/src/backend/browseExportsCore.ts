import { cachedLoad, type Cache } from './cachedLoad.ts'

// One copy of each browse.wf export file, kept raw on disk, one shared download per file. After
// MAX_AGE a conditional request (ETag) checks if it really changed.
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
}

// browse.wf's stand-in for arcanes that have no picture of their own yet (codexSecret ones such as
// Akimbo Slip Shot): every one shares it, so it is no picture of the item. Other sources do better.
export const isPlaceholderIcon = (icon: string): boolean => /\/ArcaneProjectionCT\.png$/.test(icon)

// hourly so a game patch shows up soon after browse.wf has it; an unchanged file costs only a 304
export const EXPORT_MAX_AGE = 60 * 60 * 1000

export function createExportStore(d: ExportDeps): {
  ensure: (name: string) => Promise<string>
  read: <T = any>(name: string) => Promise<T> // eslint-disable-line @typescript-eslint/no-explicit-any
} {
  const now = d.now ?? Date.now
  const maxAge = d.maxAge ?? EXPORT_MAX_AGE
  // one cache per file: its saved meta { at, version } is the saved copy; the download writes the raw text
  const caches = new Map<string, Cache<{ version: string }>>()
  const cacheFor = (name: string): Cache<{ version: string }> => {
    let c = caches.get(name)
    if (!c) {
      c = cachedLoad<{ version: string }>({
        download: async () => {
          const meta = await d.readMeta(name)
          const got = await d.fetch(name, meta?.version)
          if ('notModified' in got) {
            if (!meta) throw new Error(`${name}: 304 without a saved copy`)
            return { version: meta.version }
          }
          if (!got.text.trimStart().startsWith('{')) throw new Error(`${name}: not JSON`)
          const version = got.etag ?? String(now())
          await d.write(name, got.text, { at: now(), version })
          return { version }
        },
        readSaved: async () => {
          const meta = await d.readMeta(name)
          return meta ? { at: meta.at, data: { version: meta.version } } : null
        },
        save: (s) => d.write(name, null, { at: s.at, version: s.data.version }),
        empty: { version: '' },
        maxAge,
        now
      })
      caches.set(name, c)
    }
    return c
  }

  const ensure = async (name: string): Promise<string> => {
    const { version } = await cacheFor(name).load()
    if (!version) throw new Error(`${name}: download failed`)
    return version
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
