import lzma from 'lzma/src/lzma-d-min.js' // decompress-only script: runs in Node and in a browser
import { platform, readJson, writeJsonAtomic } from './platform/platform'
import { cachedLoad, type Saved } from './cachedLoad'
import { parseIndex } from './modStatsParse'
import { buildDeExport, EMPTY_DE, type DeExport } from './deExportParse'

// DE's Public Export: mod and arcane stats (browse.wf has none) and the newest items and relics
// that browse.wf's files do not have yet.
const ORIGINS = ['https://origin.warframe.com', 'https://content.warframe.com']
const MANIFEST = 'https://content.warframe.com/PublicExport/Manifest/'
const MAX_AGE = 7 * 24 * 60 * 60 * 1000
const MIN_MODS = 1000 // fewer means a broken export: keep the old copy
const HEADERS = { 'User-Agent': 'ToxicFrame/0.1' }
const file = (): string => platform().dataPath('de-export-2.json')

async function text(url: string): Promise<string> {
  const res = await platform().fetch(url, { headers: HEADERS })
  if (!res.ok) throw new Error(`${url} returned ${res.status}`)
  return res.text()
}

async function download(): Promise<DeExport> {
  let index: Record<string, string> | null = null
  for (const o of ORIGINS) {
    try {
      const res = await platform().fetch(`${o}/PublicExport/index_en.txt.lzma`, {
        headers: HEADERS
      })
      if (!res.ok) continue
      const txt = lzma.LZMA_WORKER.decompress(new Uint8Array(await res.arrayBuffer()))
      if (txt) {
        index = parseIndex(txt)
        break
      }
    } catch {
      // try the next origin
    }
  }
  if (!index?.ExportUpgrades) throw new Error('Public Export index unavailable')
  const get = (n: string): Promise<string | undefined> =>
    index![n] ? text(MANIFEST + index![n]) : Promise.resolve(undefined)
  const [upgrades, arcanes, warframes, weapons, recipes, resources, manifest] = await Promise.all(
    [
      'ExportUpgrades',
      'ExportRelicArcane',
      'ExportWarframes',
      'ExportWeapons',
      'ExportRecipes',
      'ExportResources',
      'ExportManifest'
    ].map(get)
  )
  const data = buildDeExport({
    upgrades,
    arcanes,
    warframes,
    weapons,
    recipes,
    resources,
    manifest
  })
  if (Object.keys(data.stats).length < MIN_MODS) throw new Error('Public Export had too few mods')
  return data
}

const cache = cachedLoad<DeExport>({
  download,
  readSaved: async () => {
    try {
      const s = await readJson<Saved<DeExport>>(file())
      return s && { ...s, data: { ...EMPTY_DE, ...s.data } }
    } catch {
      return null // unreadable: download again
    }
  },
  save: (s) => writeJsonAtomic(file(), s),
  empty: EMPTY_DE,
  maxAge: MAX_AGE
})

export const onDeExportUpdated = cache.onUpdated
export const loadDeExport = cache.load
export const peekDeExport = cache.peek
