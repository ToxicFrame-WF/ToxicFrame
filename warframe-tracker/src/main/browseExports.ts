import { app, net } from 'electron'
import { join } from 'path'
import { mkdirSync, readFileSync, writeFileSync } from 'fs'
import { createExportStore, type ExportMeta } from './browseExportsCore'

// The one place the browse.wf export files (credit: https://browse.wf) are downloaded and kept.
// Features read them through here and build their own small data from them.
const BASE = 'https://browse.wf/warframe-public-export-plus/'
const dir = (): string => join(app.getPath('userData'), 'browse-exports')
const path = (name: string, ext: string): string => join(dir(), `${name}.${ext}`)

const store = createExportStore({
  fetch: async (name, etag) => {
    const res = await net.fetch(`${BASE}${name}.json`, {
      headers: { 'User-Agent': 'ToxicFrame/0.1', ...(etag ? { 'If-None-Match': etag } : {}) }
    })
    if (res.status === 304) return { notModified: true }
    if (!res.ok) throw new Error(`${name} returned ${res.status}`)
    return { text: await res.text(), etag: res.headers.get('etag') }
  },
  readMeta: (name) => {
    try {
      return JSON.parse(readFileSync(path(name, 'meta'), 'utf8')) as ExportMeta
    } catch {
      return null
    }
  },
  readText: (name) => readFileSync(path(name, 'json'), 'utf8'),
  write: (name, text, meta) => {
    try {
      mkdirSync(dir(), { recursive: true })
      if (text !== null) writeFileSync(path(name, 'json'), text)
      writeFileSync(path(name, 'meta'), JSON.stringify(meta))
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
  valid: (data: T) => boolean = () => true
): Promise<T> {
  // a file that cannot be had counts as 'missing'; `build` decides if it can live without it
  const key = (await Promise.all(names.map((n) => store.ensure(n).catch(() => 'missing')))).join(
    '|'
  )
  const p = join(app.getPath('userData'), file)
  try {
    const saved = JSON.parse(readFileSync(p, 'utf8')) as { key: string; data: T }
    if (saved.key === key) return saved.data
  } catch {
    // nothing saved yet
  }
  const data = await build()
  if (valid(data))
    try {
      writeFileSync(p, JSON.stringify({ key, data }))
    } catch {
      // not critical
    }
  return data
}
