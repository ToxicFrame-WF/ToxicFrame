import { platform, readJson, writeJsonAtomic } from './platform/platform'
import { createExportStore, type ExportMeta } from './browseExportsCore'

// The one place the browse.wf export files (credit: https://browse.wf) are downloaded and kept.
// Features read them through here and build their own small data from them.
const BASE = 'https://browse.wf/warframe-public-export-plus/'
const path = (name: string, ext: string): string =>
  platform().dataPath('browse-exports', `${name}.${ext}`)

const store = createExportStore({
  fetch: async (name, etag) => {
    const res = await platform().fetch(`${BASE}${name}.json`, {
      headers: { 'User-Agent': 'ToxicFrame/0.1', ...(etag ? { 'If-None-Match': etag } : {}) }
    })
    if (res.status === 304) return { notModified: true }
    if (!res.ok) throw new Error(`${name} returned ${res.status}`)
    return { text: await res.text(), etag: res.headers.get('etag') }
  },
  readMeta: async (name) => {
    try {
      return await readJson<ExportMeta>(path(name, 'meta'))
    } catch {
      return null
    }
  },
  readText: async (name) => {
    const text = await platform().readText(path(name, 'json'))
    if (text === null) throw new Error(`${name}.json is missing`)
    return text
  },
  write: async (name, text, meta) => {
    try {
      if (text !== null) await platform().writeTextAtomic(path(name, 'json'), text)
      await writeJsonAtomic(path(name, 'meta'), meta)
    } catch (e) {
      console.error('Could not save', name, e)
    }
  }
})

// file name without .json, e.g. 'ExportRegions' or 'dict.en'
export const readExport = store.read
export const exportVersion = store.ensure

// Data built from export files, kept on disk until one of them changes, so a normal start
// parses nothing. Returns what `build` made (or the saved copy when the files are unchanged).
export async function derived<T>(
  file: string,
  names: string[],
  build: () => Promise<T>,
  valid: (data: T) => boolean = () => true,
  salt = '' // other data the result depends on: a change rebuilds it
): Promise<T> {
  // a file that cannot be had counts as 'missing'; `build` decides if it can live without it
  const key =
    (await Promise.all(names.map((n) => store.ensure(n).catch(() => 'missing')))).join('|') + salt
  const p = platform().dataPath(file)
  try {
    const saved = await readJson<{ key: string; data: T }>(p)
    if (saved?.key === key) return saved.data
  } catch {
    // nothing saved yet
  }
  const data = await build()
  if (valid(data))
    try {
      await writeJsonAtomic(p, { key, data })
    } catch {
      // not critical
    }
  return data
}
